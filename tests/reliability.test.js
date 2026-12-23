const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const express = require("express");
const sharp = require("sharp");
const { PDFDocument } = require("pdf-lib");

const REL_UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "bve-rel-test-"));
const REL_JWT_SECRET = crypto.randomBytes(32).toString("hex");
process.env.UPLOAD_DIR = REL_UPLOAD_DIR;
process.env.JWT_SECRET = REL_JWT_SECRET;

const { MAX_FILE_SIZE_BYTES } = require("../backend/config/env");
const {
    SCOPES,
    REVIEWER_SCOPES,
    issueAccessToken
} = require("../backend/services/jwt.service");
const { requireAuth } = require("../backend/middleware/auth.middleware");
const {
    createConcurrencyLimiter
} = require("../backend/middleware/concurrencyLimiter");
const { createRateLimiter } = require("../backend/middleware/rateLimiter");
const noStoreHeaders = require("../backend/middleware/noStore");
const {
    uploadSingleDocument,
    validateUploadedDocument
} = require("../backend/middleware/upload.middleware");
const {
    createExtractHandler
} = require("../backend/controllers/extraction.controller");
const { extractTenancyContract } = require("../backend/services/extraction.service");
const { analyzeDocumentWithGemini } = require("../backend/services/gemini.service");
const errorHandler = require("../backend/middleware/errorHandler");

const VALID_MOCK_PAYLOAD = {
    document_type: "tenancy_contract",
    extracted_fields: {
        contract_number: { value: "AJM-2026-004821", confidence: 0.98 },
        landlord_name_en: { value: "Tariq Al Mansoori", confidence: 0.96 },
        landlord_name_ar: { value: "طارق المنصوري", confidence: 0.95 },
        tenant_name_en: { value: "Suresh Nair", confidence: 0.97 },
        tenant_name_ar: { value: "سوريش ناير", confidence: 0.95 },
        property_address_en: { value: "Apt 408, Al Nuaimiya Tower 2, Ajman, UAE", confidence: 0.94 },
        property_address_ar: { value: "شقة 408، برج النعيمية 2، عجمان، الإمارات", confidence: 0.92 },
        annual_rent_aed: { value: 38000, confidence: 0.98 },
        start_date: { value: "2027-01-01", confidence: 0.97 },
        end_date: { value: "2027-12-31", confidence: 0.97 },
        raw_arabic_text: "عقد إيجار",
        raw_english_text: "TENANCY CONTRACT"
    },
    warnings: []
};

describe("Milestone 17 Step 4: Gemini Failure Matrix, Max-Size Upload & Concurrency Reliability", () => {
    let server;
    let baseUrl;
    let extractionApi;
    let authToken;
    let samplePng;
    let nextClientImpl;
    let extractTimeoutMs = 5000;
    let concurrencyLimiter;
    let rateLimiter;

    before(async () => {
        extractionApi = await import("../frontend/src/services/extractionApi.js");
        authToken = issueAccessToken({
            subject: "reliability_tester",
            role: "reviewer",
            scopes: REVIEWER_SCOPES
        }).token;

        samplePng = await sharp({
            create: {
                width: 160,
                height: 120,
                channels: 3,
                background: { r: 245, g: 245, b: 245 }
            }
        })
            .png()
            .toBuffer();

        rateLimiter = createRateLimiter({
            name: "rel-extract",
            windowMs: 60000,
            max: 100
        });
        concurrencyLimiter = createConcurrencyLimiter({ maxConcurrent: 2 });

        const app = express();
        app.post(
            "/api/v1/extract",
            noStoreHeaders,
            requireAuth([SCOPES.EXTRACT]),
            rateLimiter,
            concurrencyLimiter,
            uploadSingleDocument,
            validateUploadedDocument,
            createExtractHandler({
                extractContract: (args) =>
                    extractTenancyContract({
                        ...args,
                        timeoutMs: extractTimeoutMs,
                        analyzeDocument: (geminiArgs) =>
                            analyzeDocumentWithGemini({
                                ...geminiArgs,
                                client: nextClientImpl
                            })
                    })
            })
        );
        app.use(errorHandler);

        server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
        baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
        rateLimiter?.stopCleanup();
        await new Promise((resolve) => server.close(resolve));
        fs.rmSync(REL_UPLOAD_DIR, { recursive: true, force: true });
    });

    it("handles HTTP 429, 500, 502, 503, 504 timeout, and invalid API key safely with zero secret leakage and full temp cleanup", async () => {
        const fakeSecret = "AIzaSyFakeSecretValueNeverLeak987654321";
        const file = new File([samplePng], "contract.png", { type: "image/png" });

        const providerCases = [
            {
                name: "429 quota/rate limit",
                expectedStatus: 429,
                client: {
                    models: {
                        async generateContent() {
                            const err = new Error("RESOURCE_EXHAUSTED: quota exceeded");
                            err.status = 429;
                            throw err;
                        }
                    }
                }
            },
            {
                name: "500 provider internal error -> safe 502",
                expectedStatus: 502,
                client: {
                    models: {
                        async generateContent() {
                            const err = new Error("INTERNAL: upstream backend crash");
                            err.status = 500;
                            throw err;
                        }
                    }
                }
            },
            {
                name: "502 network failure",
                expectedStatus: 502,
                client: {
                    models: {
                        async generateContent() {
                            throw new TypeError("fetch failed: ECONNRESET");
                        }
                    }
                }
            },
            {
                name: "503 model unavailable",
                expectedStatus: 503,
                client: {
                    models: {
                        async generateContent() {
                            const err = new Error("UNAVAILABLE: model overloaded");
                            err.status = 503;
                            throw err;
                        }
                    }
                }
            },
            {
                name: "401 invalid API credentials -> safe 502 without leaking key",
                expectedStatus: 502,
                client: {
                    models: {
                        async generateContent() {
                            const err = new Error(`API_KEY_INVALID for api_key=${fakeSecret}`);
                            err.status = 401;
                            throw err;
                        }
                    }
                }
            }
        ];

        const loggedLines = [];
        const origConsoleError = console.error;
        console.error = (...args) => loggedLines.push(args.join(" "));

        try {
            for (const c of providerCases) {
                nextClientImpl = c.client;
                await assert.rejects(
                    () => extractionApi.extractContractDocument(file, { baseUrl, token: authToken }),
                    (err) => {
                        assert.equal(err.status, c.expectedStatus, `Case failed: ${c.name}`);
                        assert.equal(err.retryable, true, `Expected retryable=true for ${c.name}`);
                        assert.equal(err.message.includes(fakeSecret), false);
                        return true;
                    }
                );
                assert.deepEqual(fs.readdirSync(REL_UPLOAD_DIR), []);
            }

            // Timeout -> 504
            extractTimeoutMs = 30;
            nextClientImpl = {
                models: {
                    async generateContent({ config }) {
                        return new Promise((_, reject) => {
                            config?.abortSignal?.addEventListener("abort", () => {
                                const abortErr = new Error("aborted");
                                abortErr.name = "AbortError";
                                reject(abortErr);
                            });
                        });
                    }
                }
            };
            await assert.rejects(
                () => extractionApi.extractContractDocument(file, { baseUrl, token: authToken }),
                (err) => err.status === 504 && err.retryable === true
            );
            assert.deepEqual(fs.readdirSync(REL_UPLOAD_DIR), []);

            // Verify secret never leaked into server error logs
            assert.equal(loggedLines.join("\n").includes(fakeSecret), false);
        } finally {
            extractTimeoutMs = 5000;
            console.error = origConsoleError;
        }
    });

    it("rejects empty output, Markdown-fenced JSON, invalid JSON, missing fields, and unsupported DOCX cleanly", async () => {
        const file = new File([samplePng], "contract.png", { type: "image/png" });
        const malformedOutputs = [
            { name: "empty text", response: { text: "" } },
            { name: "markdown fenced JSON", response: { text: "```json\n{}\n```" } },
            { name: "invalid JSON syntax", response: { text: "{broken" } },
            {
                name: "missing required fields",
                response: {
                    text: JSON.stringify({
                        document_type: "tenancy_contract",
                        extracted_fields: { contract_number: { value: "X", confidence: 0.9 } },
                        warnings: []
                    })
                }
            }
        ];

        for (const item of malformedOutputs) {
            nextClientImpl = {
                models: {
                    async generateContent() {
                        return item.response;
                    }
                }
            };
            await assert.rejects(
                () => extractionApi.extractContractDocument(file, { baseUrl, token: authToken }),
                (err) => err.status === 502 && err.retryable === true,
                `Expected 502 for ${item.name}`
            );
            assert.deepEqual(fs.readdirSync(REL_UPLOAD_DIR), []);
        }

        // Unsupported DOCX rejected at 415 BEFORE Gemini is invoked
        let geminiCalled = false;
        nextClientImpl = {
            models: {
                async generateContent() {
                    geminiCalled = true;
                    return { text: JSON.stringify(VALID_MOCK_PAYLOAD) };
                }
            }
        };
        const docx = new File([Buffer.from("PK\x03\x04dummy")], "lease.docx", {
            type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        });
        await assert.rejects(
            () => extractionApi.extractContractDocument(docx, { baseUrl, token: authToken }),
            (err) => err.status === 415 && err.retryable === false
        );
        assert.equal(geminiCalled, false);
        assert.deepEqual(fs.readdirSync(REL_UPLOAD_DIR), []);
    });

    it("handles near-maximum (~4.8 MB) single-page PDF cleanly, rejects >5 MB with 413, and enforces concurrency limit cleanly", async () => {
        nextClientImpl = {
            models: {
                async generateContent() {
                    return { text: JSON.stringify(VALID_MOCK_PAYLOAD) };
                }
            }
        };

        // 1. Near-maximum valid single-page PDF (~4.8 MB, padded via PDF comment lines before %%EOF)
        const pdfDoc = await PDFDocument.create();
        pdfDoc.addPage([400, 600]).drawText("Near max size test contract", { x: 40, y: 500 });
        const basePdf = Buffer.from(await pdfDoc.save());
        const targetNearMax = Math.floor(4.8 * 1024 * 1024);
        const padSize = Math.max(0, targetNearMax - basePdf.length);
        // Append trailing comment padding after %%EOF? Better: pad with whitespace comment lines before end; pdf-lib accepts trailing whitespace/comments cleanly
        const nearMaxPdf = Buffer.concat([
            basePdf,
            Buffer.from(`\n%${"A".repeat(Math.max(0, padSize - 2))}\n`)
        ]);
        assert.ok(nearMaxPdf.length < MAX_FILE_SIZE_BYTES);

        const nearMaxFile = new File([nearMaxPdf], "near_max_4_8mb.pdf", {
            type: "application/pdf"
        });
        const okRes = await extractionApi.extractContractDocument(nearMaxFile, {
            baseUrl,
            token: authToken
        });
        assert.equal(okRes.document_type, "tenancy_contract");
        assert.deepEqual(fs.readdirSync(REL_UPLOAD_DIR), []);

        // 2. Over-maximum (> 5 MB) rejected with 413 and zero leftover partial temp files
        const overMaxPdf = Buffer.concat([
            basePdf,
            Buffer.alloc(MAX_FILE_SIZE_BYTES + 2048, 0x20)
        ]);
        const overMaxFile = new File([overMaxPdf], "over_5mb.pdf", {
            type: "application/pdf"
        });
        await assert.rejects(
            () => extractionApi.extractContractDocument(overMaxFile, {
                baseUrl,
                token: authToken
            }),
            (err) => err.status === 413 && err.retryable === false
        );
        assert.deepEqual(fs.readdirSync(REL_UPLOAD_DIR), []);

        // 3. Concurrent burst of 5 requests against maxConcurrent=2 -> 2 succeed, 3 hit 503
        const resolvers = [];
        let notifyTwoEntered;
        const twoEnteredPromise = new Promise((resolve) => {
            notifyTwoEntered = resolve;
        });

        nextClientImpl = {
            models: {
                async generateContent() {
                    await new Promise((resolve) => {
                        resolvers.push(resolve);
                        if (resolvers.length === 2) {
                            notifyTwoEntered();
                        }
                    });
                    return { text: JSON.stringify(VALID_MOCK_PAYLOAD) };
                }
            }
        };

        const burstFile = new File([samplePng], "burst.png", { type: "image/png" });
        const pending = Array.from({ length: 5 }, () =>
            extractionApi
                .extractContractDocument(burstFile, { baseUrl, token: authToken })
                .then(() => ({ ok: true, status: 200 }))
                .catch((err) => ({ ok: false, status: err.status, message: err.message }))
        );

        // Deterministically wait until both allowed concurrent requests reach Gemini
        await twoEnteredPromise;
        while (resolvers.length > 0) {
            resolvers.shift()();
        }

        const outcomes = await Promise.all(pending);
        const succeededCount = outcomes.filter((o) => o.status === 200).length;
        const rejected503Count = outcomes.filter((o) => o.status === 503).length;
        assert.equal(succeededCount, 2);
        assert.equal(rejected503Count, 3);
        assert.equal(concurrencyLimiter.getInFlightCount(), 0);
        assert.deepEqual(fs.readdirSync(REL_UPLOAD_DIR), []);
    });
});
