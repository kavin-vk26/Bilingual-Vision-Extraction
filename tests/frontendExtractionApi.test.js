const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const isolatedUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "bve-fe-extract-test-"));
process.env.UPLOAD_DIR = isolatedUploadDir;
process.env.JWT_SECRET = crypto.randomBytes(32).toString("hex");

const app = require("../backend/app");
const { issueAccessToken, REVIEWER_SCOPES } = require("../backend/services/jwt.service");

describe("Frontend extractionApi.js — failure handling, verbatim data & single-attempt guarantees", () => {
    let extractionApi;
    let server;
    let baseUrl;
    let authToken;
    const samplePdf = new File(
        [Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n")],
        "contract.pdf",
        { type: "application/pdf" }
    );

    before(async () => {
        extractionApi = await import("../frontend/src/services/extractionApi.js");
        authToken = issueAccessToken({
            subject: "frontend_extract_test",
            role: "reviewer",
            scopes: REVIEWER_SCOPES
        }).token;
        server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
        baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
        await new Promise((resolve) => server.close(resolve));
        fs.rmSync(isolatedUploadDir, { recursive: true, force: true });
    });

    it("preserves backend confidence values and raw bilingual Unicode text verbatim without modifying them", async () => {
        let fetchCalls = 0;
        let capturedOptions = null;
        let capturedUrl = "";

        const backendPayload = {
            document_type: "tenancy_contract",
            processing_time_ms: 4120,
            extracted_fields: {
                contract_number: { value: "AJM-2026-004821", confidence: 1 },
                landlord_name_en: { value: "Tariq Al Mansoori", confidence: 0.73 },
                landlord_name_ar: { value: "طارق المنصوري", confidence: 1 },
                tenant_name_en: { value: "Suresh Nair", confidence: 0.91 },
                tenant_name_ar: { value: null, confidence: 0 },
                property_address_en: {
                    value: "Apt 408, Al Nuaimiya Tower 2, Ajman, UAE",
                    confidence: 0.88
                },
                property_address_ar: {
                    value: "شقة ١٢٠٦، برج النعيمية 2، عجمان، الإمارات",
                    confidence: 0.82
                },
                annual_rent_aed: { value: 38000, confidence: 1 },
                start_date: { value: "2027-01-01", confidence: 1 },
                end_date: { value: "2027-12-31", confidence: 1 },
                raw_arabic_text: "عقد إيجار ﵏ شقة ١٢٠٦ Note: Mixed footer text",
                raw_english_text: "TENANCY CONTRACT — AED 38,000 / year"
            },
            warnings: ["Tenant Arabic name missing."]
        };

        const mockFetch = async (url, options) => {
            fetchCalls += 1;
            capturedUrl = url;
            capturedOptions = options;
            return {
                ok: true,
                status: 200,
                async json() {
                    return backendPayload;
                }
            };
        };

        const result = await extractionApi.extractContractDocument(samplePdf, {
            baseUrl: "http://localhost:5000/",
            fetchImpl: mockFetch
        });

        assert.equal(fetchCalls, 1);
        assert.equal(capturedUrl, "http://localhost:5000/api/v1/extract");
        assert.equal(capturedOptions.method, "POST");
        assert.equal(capturedOptions.headers, undefined);
        assert.ok(capturedOptions.body instanceof FormData);
        assert.equal(capturedOptions.body.get("document").name, "contract.pdf");

        // Confidence values and raw text must remain strictly unmodified
        assert.deepEqual(result, backendPayload);
        assert.equal(result.extracted_fields.contract_number.confidence, 1);
        assert.equal(result.extracted_fields.landlord_name_en.confidence, 0.73);
        assert.equal(result.extracted_fields.tenant_name_ar.confidence, 0);
        assert.equal(
            result.extracted_fields.raw_arabic_text,
            "عقد إيجار ﵏ شقة ١٢٠٦ Note: Mixed footer text"
        );
    });

    it("handles HTTP 503, 429, 502, and 504 errors cleanly with retryable=true and ZERO automatic retries", async () => {
        const failureCases = [
            { status: 503, backendMessage: "Configured AI model is currently unavailable.", pattern: /503|temporarily unavailable/i },
            { status: 429, backendMessage: "AI service rate limit or quota exceeded.", pattern: /429|rate limit|quota/i },
            { status: 502, backendMessage: "Unable to reach the AI service. Please try again.", pattern: /AI service|502/i },
            { status: 504, backendMessage: "AI document analysis timed out.", pattern: /504|timed out/i }
        ];

        for (const testCase of failureCases) {
            let calls = 0;
            const mockFetch = async () => {
                calls += 1;
                return {
                    ok: false,
                    status: testCase.status,
                    async json() {
                        return { success: false, message: testCase.backendMessage };
                    }
                };
            };

            await assert.rejects(
                () =>
                    extractionApi.extractContractDocument(samplePdf, {
                        baseUrl: "http://localhost:5000",
                        fetchImpl: mockFetch
                    }),
                (err) => {
                    assert.equal(err.status, testCase.status);
                    assert.equal(err.retryable, true);
                    assert.match(err.message, testCase.pattern);
                    return true;
                }
            );

            // Must NEVER automatically retry and burn quota
            assert.equal(calls, 1, `Expected exactly 1 request for HTTP ${testCase.status}`);
        }
    });

    it("handles network failures with retryable=true and ZERO automatic retries", async () => {
        let calls = 0;
        const mockFetch = async () => {
            calls += 1;
            throw new TypeError("fetch failed");
        };

        await assert.rejects(
            () =>
                extractionApi.extractContractDocument(samplePdf, {
                    baseUrl: "http://localhost:5000",
                    fetchImpl: mockFetch
                }),
            (err) => {
                assert.equal(err.isNetworkError, true);
                assert.equal(err.retryable, true);
                assert.match(err.message, /Unable to reach the extraction server/i);
                return true;
            }
        );

        assert.equal(calls, 1);
    });

    it("surfaces non-retryable 400 validation errors from live Express POST /api/v1/extract", async () => {
        const corruptedPng = new File(
            [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00])],
            "corrupted.png",
            { type: "image/png" }
        );

        await assert.rejects(
            () => extractionApi.extractContractDocument(corruptedPng, { baseUrl, token: authToken }),
            (err) => {
                assert.equal(err.status, 400);
                assert.equal(err.retryable, false);
                assert.match(err.message, /corrupted or unreadable/i);
                return true;
            }
        );

        assert.deepEqual(fs.readdirSync(isolatedUploadDir), []);
    });

    it("preserves specific backend 429 rate-limit and 503 concurrency-limit messages accurately", () => {
        const concurrency = extractionApi.mapExtractionHttpError(
            503,
            "The server is currently processing the maximum number of concurrent extractions. Please retry shortly."
        );
        assert.equal(concurrency.retryable, true);
        assert.match(concurrency.message, /maximum number of concurrent extractions/i);
        assert.match(concurrency.message, /503/);

        const apiRateLimit = extractionApi.mapExtractionHttpError(
            429,
            "Extraction rate limit exceeded. Please wait before retrying."
        );
        assert.equal(apiRateLimit.retryable, true);
        assert.match(apiRateLimit.message, /Extraction rate limit exceeded/i);
        assert.match(apiRateLimit.message, /429/);
    });
});
