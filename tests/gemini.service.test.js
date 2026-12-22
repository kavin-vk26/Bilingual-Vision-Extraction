const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const express = require("express");
const sharp = require("sharp");

// Isolate this test suite's temporary upload directory so parallel test processes never collide
const isolatedUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "bve-gemini-test-"));
process.env.UPLOAD_DIR = isolatedUploadDir;

const { analyzeDocumentWithGemini } = require("../backend/services/gemini.service");
const {
    uploadSingleDocument,
    validateUploadedDocument
} = require("../backend/middleware/upload.middleware");
const { createVisionAnalyzeHandler } = require("../backend/controllers/vision.controller");
const errorHandler = require("../backend/middleware/errorHandler");

describe("Gemini Vision service (mocked client — zero API quota)", () => {
    let pngBuffer;
    let jpegBuffer;
    const pdfBuffer = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n");

    before(async () => {
        pngBuffer = await sharp({
            create: {
                width: 120,
                height: 80,
                channels: 3,
                background: { r: 245, g: 245, b: 245 }
            }
        })
            .png()
            .toBuffer();

        jpegBuffer = await sharp({
            create: {
                width: 120,
                height: 80,
                channels: 3,
                background: { r: 245, g: 245, b: 245 }
            }
        })
            .jpeg({ quality: 90 })
            .toBuffer();
    });

    it("submits a PNG buffer as base64 inlineData and returns a structured analysis response", async () => {
        let capturedRequest = null;
        const mockClient = {
            models: {
                async generateContent(req) {
                    capturedRequest = req;
                    return {
                        text: "Contract No: AJM-2026-004821 | Landlord: Tariq Al Mansoori / طارق المنصوري",
                        candidates: [{ finishReason: "STOP" }],
                        usageMetadata: {
                            promptTokenCount: 250,
                            candidatesTokenCount: 45,
                            totalTokenCount: 295
                        }
                    };
                }
            }
        };

        const result = await analyzeDocumentWithGemini({
            buffer: pngBuffer,
            mimeType: "image/png",
            model: "gemini-2.5-flash",
            client: mockClient
        });

        assert.equal(capturedRequest.model, "gemini-2.5-flash");
        assert.equal(capturedRequest.contents[0].parts[0].inlineData.mimeType, "image/png");
        assert.equal(
            capturedRequest.contents[0].parts[0].inlineData.data,
            pngBuffer.toString("base64")
        );
        assert.equal(result.mimeType, "image/png");
        assert.equal(result.finishReason, "STOP");
        assert.equal(result.usageMetadata.totalTokenCount, 295);
        assert.match(result.text, /AJM-2026-004821/);
        assert.ok(result.processingTimeMs >= 0);
    });

    it("submits a JPEG buffer as base64 inlineData cleanly", async () => {
        let capturedMime = "";
        const mockClient = {
            models: {
                async generateContent(req) {
                    capturedMime = req.contents[0].parts[0].inlineData.mimeType;
                    return {
                        candidates: [
                            {
                                finishReason: "STOP",
                                content: {
                                    parts: [{ text: "Tenant: Suresh Nair / سوريش ناير" }]
                                }
                            }
                        ]
                    };
                }
            }
        };

        const result = await analyzeDocumentWithGemini({
            buffer: jpegBuffer,
            mimeType: "image/jpeg",
            client: mockClient
        });

        assert.equal(capturedMime, "image/jpeg");
        assert.match(result.text, /Suresh Nair/);
    });

    it("submits a PDF buffer as base64 inlineData without rasterization", async () => {
        let capturedInline = null;
        const mockClient = {
            models: {
                async generateContent(req) {
                    capturedInline = req.contents[0].parts[0].inlineData;
                    return { text: "Annual Rent: AED 38,000 / 38,000 درهم إماراتي" };
                }
            }
        };

        const result = await analyzeDocumentWithGemini({
            buffer: pdfBuffer,
            mimeType: "application/pdf",
            client: mockClient
        });

        assert.equal(capturedInline.mimeType, "application/pdf");
        assert.equal(capturedInline.data, pdfBuffer.toString("base64"));
        assert.match(result.text, /38,000/);
    });

    it("rejects invalid or missing API keys with safe non-leaking errors", async () => {
        await assert.rejects(
            () =>
                analyzeDocumentWithGemini({
                    buffer: pngBuffer,
                    mimeType: "image/png",
                    apiKey: ""
                }),
            (err) => {
                assert.equal(err.status, 503);
                assert.equal(err.code, "GEMINI_NOT_CONFIGURED");
                return true;
            }
        );

        const invalidKeyClient = {
            models: {
                async generateContent() {
                    const err = new Error("Request failed: API_KEY_INVALID for key secret-123");
                    err.status = 401;
                    throw err;
                }
            }
        };

        await assert.rejects(
            () =>
                analyzeDocumentWithGemini({
                    buffer: pngBuffer,
                    mimeType: "image/png",
                    client: invalidKeyClient
                }),
            (err) => {
                assert.equal(err.status, 502);
                assert.equal(err.code, "GEMINI_AUTH_ERROR");
                assert.ok(!err.message.includes("secret-123"));
                return true;
            }
        );
    });

    it("rejects empty or unexpected model responses safely with HTTP 502", async () => {
        const emptyClient = {
            models: {
                async generateContent() {
                    return { text: "   ", candidates: [] };
                }
            }
        };

        await assert.rejects(
            () =>
                analyzeDocumentWithGemini({
                    buffer: pngBuffer,
                    mimeType: "image/png",
                    client: emptyClient
                }),
            (err) => {
                assert.equal(err.status, 502);
                assert.equal(err.code, "GEMINI_EMPTY_RESPONSE");
                return true;
            }
        );

        const nullClient = {
            models: {
                async generateContent() {
                    return null;
                }
            }
        };

        await assert.rejects(
            () =>
                analyzeDocumentWithGemini({
                    buffer: pngBuffer,
                    mimeType: "image/png",
                    client: nullClient
                }),
            (err) => {
                assert.equal(err.status, 502);
                assert.equal(err.code, "GEMINI_EMPTY_RESPONSE");
                return true;
            }
        );
    });

    it("handles network failures, quota limits, unavailable models, and timeouts cleanly", async () => {
        // 1. Network failure
        await assert.rejects(
            () =>
                analyzeDocumentWithGemini({
                    buffer: pngBuffer,
                    mimeType: "image/png",
                    client: {
                        models: {
                            async generateContent() {
                                throw new TypeError("fetch failed");
                            }
                        }
                    }
                }),
            (err) => err.status === 502 && err.code === "GEMINI_UPSTREAM_ERROR"
        );

        // 2. Quota / rate limit (429)
        await assert.rejects(
            () =>
                analyzeDocumentWithGemini({
                    buffer: pngBuffer,
                    mimeType: "image/png",
                    client: {
                        models: {
                            async generateContent() {
                                const err = new Error("RESOURCE_EXHAUSTED: quota exceeded");
                                err.status = 429;
                                throw err;
                            }
                        }
                    }
                }),
            (err) => err.status === 429 && err.code === "GEMINI_QUOTA_EXCEEDED"
        );

        // 3. Model unavailable (404 / 503)
        await assert.rejects(
            () =>
                analyzeDocumentWithGemini({
                    buffer: pngBuffer,
                    mimeType: "image/png",
                    client: {
                        models: {
                            async generateContent() {
                                const err = new Error("models/unknown-model is NOT_FOUND");
                                err.status = 404;
                                throw err;
                            }
                        }
                    }
                }),
            (err) => err.status === 503 && err.code === "GEMINI_MODEL_UNAVAILABLE"
        );

        // 4. Timeout + AbortSignal propagation
        let observedSignal = null;
        await assert.rejects(
            () =>
                analyzeDocumentWithGemini({
                    buffer: pngBuffer,
                    mimeType: "image/png",
                    timeoutMs: 25,
                    client: {
                        models: {
                            generateContent(req) {
                                observedSignal = req.config.abortSignal;
                                return new Promise(() => {});
                            }
                        }
                    }
                }),
            (err) => err.status === 504 && err.code === "GEMINI_TIMEOUT"
        );
        assert.equal(observedSignal?.aborted, true);
    });
});

describe("Vision analyze controller pipeline (temp cleanup before Gemini call)", () => {
    let server;
    let baseUrl;
    let validPng;
    let nextAnalyzeFn;
    let lastUploadedFilePath = "";

    before(async () => {
        validPng = await sharp({
            create: {
                width: 100,
                height: 80,
                channels: 3,
                background: { r: 245, g: 245, b: 245 }
            }
        })
            .png()
            .toBuffer();

        const testApp = express();
        testApp.post(
            "/api/v1/vision/analyze",
            uploadSingleDocument,
            (req, res, next) => {
                lastUploadedFilePath = req.file?.path || "";
                next();
            },
            validateUploadedDocument,
            createVisionAnalyzeHandler({
                analyzeDocument: (args) => nextAnalyzeFn(args)
            })
        );
        testApp.use(errorHandler);

        server = http.createServer(testApp);
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
        baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
        await new Promise((resolve) => server.close(resolve));
        fs.rmSync(isolatedUploadDir, { recursive: true, force: true });
    });

    it("deletes temporary upload file BEFORE invoking Gemini and returns structured JSON", async () => {
        let tempFileExistedDuringGeminiCall = true;
        lastUploadedFilePath = "";

        nextAnalyzeFn = async ({ buffer, mimeType }) => {
            tempFileExistedDuringGeminiCall = fs.existsSync(lastUploadedFilePath);
            assert.ok(Buffer.isBuffer(buffer));
            assert.equal(mimeType, "image/png");
            return {
                model: "gemini-2.5-flash",
                mimeType,
                text: "Verified bilingual tenancy contract summary.",
                finishReason: "STOP",
                usageMetadata: { totalTokenCount: 150 },
                processingTimeMs: 12
            };
        };

        const formData = new FormData();
        formData.append("document", new File([validPng], "contract.png", { type: "image/png" }));

        const res = await fetch(`${baseUrl}/api/v1/vision/analyze`, {
            method: "POST",
            body: formData
        });
        const body = await res.json();

        assert.equal(res.status, 200);
        assert.equal(body.success, true);
        assert.ok(lastUploadedFilePath, "Expected Multer to write a temporary file path");
        assert.equal(tempFileExistedDuringGeminiCall, false);
        assert.equal(fs.existsSync(lastUploadedFilePath), false);
        assert.equal(body.data.tempFileCleanedUp, true);
        assert.equal(body.data.preprocessing.applied, true);
        assert.equal(body.data.analysis.model, "gemini-2.5-flash");
    });

    it("returns safe operational Gemini errors in production without leaking temp files", async () => {
        const originalEnv = process.env.NODE_ENV;
        lastUploadedFilePath = "";
        process.env.NODE_ENV = "production";

        nextAnalyzeFn = async () => {
            const err = new Error("Unable to reach the AI service. Please try again.");
            err.status = 502;
            err.isGeminiError = true;
            throw err;
        };

        try {
            const formData = new FormData();
            formData.append(
                "document",
                new File([validPng], "contract.png", { type: "image/png" })
            );

            const res = await fetch(`${baseUrl}/api/v1/vision/analyze`, {
                method: "POST",
                body: formData
            });
            const body = await res.json();

            assert.equal(res.status, 502);
            assert.equal(body.success, false);
            assert.equal(body.message, "Unable to reach the AI service. Please try again.");
            assert.ok(lastUploadedFilePath, "Expected Multer to write a temporary file path");
            assert.equal(fs.existsSync(lastUploadedFilePath), false);
        } finally {
            process.env.NODE_ENV = originalEnv;
        }
    });
});
