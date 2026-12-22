const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const express = require("express");
const sharp = require("sharp");

const isolatedUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "bve-extract-test-"));
process.env.UPLOAD_DIR = isolatedUploadDir;

const {
    STRUCTURED_FIELD_KEYS,
    isValidCalendarIsoDate,
    tenancyContractSchema
} = require("../backend/schemas/tenancyContract.schema");
const { extractTenancyContract } = require("../backend/services/extraction.service");
const {
    uploadSingleDocument,
    validateUploadedDocument
} = require("../backend/middleware/upload.middleware");
const { createExtractHandler } = require("../backend/controllers/extraction.controller");
const errorHandler = require("../backend/middleware/errorHandler");

function makeSampleModelPayload(overrides = {}) {
    return {
        document_type: "tenancy_contract",
        extracted_fields: {
            contract_number: { value: "AJM-2026-004821", confidence: 0.99 },
            landlord_name_en: { value: "Tariq Al Mansoori", confidence: 0.97 },
            landlord_name_ar: { value: "طارق المنصوري", confidence: 0.96 },
            tenant_name_en: { value: "Suresh Nair", confidence: 0.97 },
            tenant_name_ar: { value: "سوريش ناير", confidence: 0.96 },
            property_address_en: {
                value: "Apt 408, Al Nuaimiya Tower 2, Ajman, UAE",
                confidence: 0.95
            },
            property_address_ar: {
                value: "شقة 408، برج النعيمية 2، عجمان، الإمارات",
                confidence: 0.94
            },
            annual_rent_aed: { value: 38000, confidence: 0.99 },
            start_date: { value: "2027-01-01", confidence: 0.98 },
            end_date: { value: "2027-12-31", confidence: 0.98 },
            raw_arabic_text: "عقد إيجار رقم العقد AJM-2026-004821 طارق المنصوري سوريش ناير",
            raw_english_text: "TENANCY CONTRACT Contract No. AJM-2026-004821 Tariq Al Mansoori Suresh Nair"
        },
        warnings: [],
        ...overrides
    };
}

describe("Bilingual extraction schema & extraction.service.js (mocked Gemini)", () => {
    const dummyBuffer = Buffer.from("fake-preprocessed-image-bytes");

    it("extracts a complete bilingual contract matching the exact assessment JSON schema", async () => {
        let capturedCall = null;
        const mockAnalyze = async (args) => {
            capturedCall = args;
            return {
                text: JSON.stringify(makeSampleModelPayload())
            };
        };

        const result = await extractTenancyContract({
            buffer: dummyBuffer,
            mimeType: "image/png",
            analyzeDocument: mockAnalyze
        });

        assert.equal(capturedCall.config.temperature, 0);
        assert.equal(capturedCall.config.responseMimeType, "application/json");
        assert.ok(capturedCall.config.responseJsonSchema);

        assert.deepEqual(Object.keys(result), [
            "document_type",
            "processing_time_ms",
            "extracted_fields",
            "warnings"
        ]);
        assert.deepEqual(Object.keys(result.extracted_fields), [
            ...STRUCTURED_FIELD_KEYS,
            "raw_arabic_text",
            "raw_english_text"
        ]);
        assert.equal(result.document_type, "tenancy_contract");
        assert.ok(Number.isInteger(result.processing_time_ms) && result.processing_time_ms > 0);
        assert.equal(result.extracted_fields.annual_rent_aed.value, 38000);
        assert.equal(typeof result.extracted_fields.raw_arabic_text, "string");
        assert.equal(typeof result.extracted_fields.raw_english_text, "string");
    });

    it("handles Arabic-only and English-only contracts without cross-language translation", async () => {
        const arabicOnly = makeSampleModelPayload();
        arabicOnly.extracted_fields.landlord_name_en = { value: null, confidence: 0.0 };
        arabicOnly.extracted_fields.tenant_name_en = { value: null, confidence: 0.0 };
        arabicOnly.extracted_fields.property_address_en = { value: null, confidence: 0.0 };
        arabicOnly.extracted_fields.raw_english_text = "";

        const arRes = await extractTenancyContract({
            buffer: dummyBuffer,
            mimeType: "image/png",
            analyzeDocument: async () => ({ text: JSON.stringify(arabicOnly) })
        });
        assert.equal(arRes.extracted_fields.landlord_name_en.value, null);
        assert.equal(arRes.extracted_fields.landlord_name_en.confidence, 0);
        assert.equal(arRes.extracted_fields.raw_english_text, "");
        assert.equal(arRes.extracted_fields.landlord_name_ar.value, "طارق المنصوري");

        const englishOnly = makeSampleModelPayload();
        englishOnly.extracted_fields.landlord_name_ar = { value: null, confidence: 0.0 };
        englishOnly.extracted_fields.tenant_name_ar = { value: null, confidence: 0.0 };
        englishOnly.extracted_fields.property_address_ar = { value: null, confidence: 0.0 };
        englishOnly.extracted_fields.raw_arabic_text = "";

        const enRes = await extractTenancyContract({
            buffer: dummyBuffer,
            mimeType: "application/pdf",
            analyzeDocument: async () => ({ text: JSON.stringify(englishOnly) })
        });
        assert.equal(enRes.extracted_fields.landlord_name_ar.value, null);
        assert.equal(enRes.extracted_fields.raw_arabic_text, "");
        assert.equal(enRes.extracted_fields.landlord_name_en.value, "Tariq Al Mansoori");
    });

    it("normalizes missing/blank values to null with 0.0 confidence", async () => {
        const partial = makeSampleModelPayload();
        partial.extracted_fields.landlord_name_ar = { value: "   ", confidence: 0.4 };
        partial.extracted_fields.annual_rent_aed = { value: null, confidence: 0.35 };
        partial.extracted_fields.end_date = { value: null, confidence: 0.2 };

        const result = await extractTenancyContract({
            buffer: dummyBuffer,
            mimeType: "image/jpeg",
            analyzeDocument: async () => ({ text: JSON.stringify(partial) })
        });

        assert.deepEqual(result.extracted_fields.landlord_name_ar, { value: null, confidence: 0 });
        assert.deepEqual(result.extracted_fields.annual_rent_aed, { value: null, confidence: 0 });
        assert.deepEqual(result.extracted_fields.end_date, { value: null, confidence: 0 });
    });

    it("handles unrelated readable documents with document_type 'unknown', all-null fields, and warning", async () => {
        const unrelated = makeSampleModelPayload({
            document_type: "unknown",
            warnings: []
        });
        unrelated.extracted_fields.raw_arabic_text = "فاتورة كهرباء";
        unrelated.extracted_fields.raw_english_text = "UTILITY INVOICE #9921";

        const result = await extractTenancyContract({
            buffer: dummyBuffer,
            mimeType: "image/png",
            analyzeDocument: async () => ({ text: JSON.stringify(unrelated) })
        });

        assert.equal(result.document_type, "unknown");
        for (const key of STRUCTURED_FIELD_KEYS) {
            assert.deepEqual(result.extracted_fields[key], { value: null, confidence: 0 });
        }
        assert.equal(result.extracted_fields.raw_arabic_text, "فاتورة كهرباء");
        assert.equal(result.extracted_fields.raw_english_text, "UTILITY INVOICE #9921");
        assert.ok(result.warnings.length >= 1);
    });

    it("validates real calendar dates (leap year vs impossible dates) and warns if end_date < start_date", async () => {
        assert.equal(isValidCalendarIsoDate("2028-02-29"), true);
        assert.equal(isValidCalendarIsoDate("2027-02-29"), false);
        assert.equal(isValidCalendarIsoDate("2027-04-31"), false);

        const badCalendar = makeSampleModelPayload();
        badCalendar.extracted_fields.end_date = { value: "2027-02-29", confidence: 0.9 };

        await assert.rejects(
            () =>
                extractTenancyContract({
                    buffer: dummyBuffer,
                    mimeType: "image/png",
                    analyzeDocument: async () => ({ text: JSON.stringify(badCalendar) })
                }),
            (err) => err.status === 502 && err.code === "EXTRACTION_SCHEMA_INVALID"
        );

        const reversedDates = makeSampleModelPayload();
        reversedDates.extracted_fields.start_date = { value: "2028-05-01", confidence: 0.95 };
        reversedDates.extracted_fields.end_date = { value: "2027-05-01", confidence: 0.95 };

        const res = await extractTenancyContract({
            buffer: dummyBuffer,
            mimeType: "image/png",
            analyzeDocument: async () => ({ text: JSON.stringify(reversedDates) })
        });
        assert.ok(res.warnings.some((w) => /earlier than start_date/i.test(w)));
    });

    it("rejects Markdown-wrapped JSON, malformed JSON, extra fields, string rent, and invalid confidence", async () => {
        // 1. Markdown fences
        await assert.rejects(
            () =>
                extractTenancyContract({
                    buffer: dummyBuffer,
                    mimeType: "image/png",
                    analyzeDocument: async () => ({
                        text: "```json\n" + JSON.stringify(makeSampleModelPayload()) + "\n```"
                    })
                }),
            (err) => err.status === 502 && err.code === "EXTRACTION_INVALID_JSON"
        );

        // 2. Formatted currency string instead of number
        const stringRent = makeSampleModelPayload();
        stringRent.extracted_fields.annual_rent_aed = {
            value: "AED 38,000 / year",
            confidence: 0.95
        };
        await assert.rejects(
            () =>
                extractTenancyContract({
                    buffer: dummyBuffer,
                    mimeType: "image/png",
                    analyzeDocument: async () => ({ text: JSON.stringify(stringRent) })
                }),
            (err) => err.status === 502 && err.code === "EXTRACTION_SCHEMA_INVALID"
        );

        // 3. Confidence > 1.0
        const badConfidence = makeSampleModelPayload();
        badConfidence.extracted_fields.contract_number.confidence = 1.25;
        await assert.rejects(
            () =>
                extractTenancyContract({
                    buffer: dummyBuffer,
                    mimeType: "image/png",
                    analyzeDocument: async () => ({ text: JSON.stringify(badConfidence) })
                }),
            (err) => err.status === 502 && err.code === "EXTRACTION_SCHEMA_INVALID"
        );

        // 4. Extra unallowed top-level property
        const extraProp = makeSampleModelPayload({ extra_field: "unexpected" });
        await assert.rejects(
            () =>
                extractTenancyContract({
                    buffer: dummyBuffer,
                    mimeType: "image/png",
                    analyzeDocument: async () => ({ text: JSON.stringify(extraProp) })
                }),
            (err) => err.status === 502 && err.code === "EXTRACTION_SCHEMA_INVALID"
        );
    });
});

describe("POST /api/v1/extract route & controller integration", () => {
    let server;
    let baseUrl;
    let validPng;
    let lastUploadedFilePath = "";
    let nextExtractFn;

    before(async () => {
        validPng = await sharp({
            create: {
                width: 120,
                height: 80,
                channels: 3,
                background: { r: 245, g: 245, b: 245 }
            }
        })
            .png()
            .toBuffer();

        const testApp = express();
        testApp.post(
            "/api/v1/extract",
            uploadSingleDocument,
            (req, res, next) => {
                lastUploadedFilePath = req.file?.path || "";
                next();
            },
            validateUploadedDocument,
            createExtractHandler({
                extractContract: (args) => nextExtractFn(args)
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

    it("deletes temp file BEFORE extraction and returns the exact assessment JSON schema verbatim", async () => {
        let existedDuringExtract = true;
        lastUploadedFilePath = "";

        nextExtractFn = async ({ buffer, mimeType, startTime }) => {
            existedDuringExtract = fs.existsSync(lastUploadedFilePath);
            return extractTenancyContract({
                buffer,
                mimeType,
                startTime,
                analyzeDocument: async () => ({ text: JSON.stringify(makeSampleModelPayload()) })
            });
        };

        const formData = new FormData();
        formData.append("document", new File([validPng], "contract.png", { type: "image/png" }));

        const res = await fetch(`${baseUrl}/api/v1/extract`, {
            method: "POST",
            body: formData
        });
        const body = await res.json();

        assert.equal(res.status, 200);
        assert.equal(existedDuringExtract, false);
        assert.equal(fs.existsSync(lastUploadedFilePath), false);
        assert.equal(tenancyContractSchema.safeParse(body).success, true);
        assert.deepEqual(Object.keys(body), [
            "document_type",
            "processing_time_ms",
            "extracted_fields",
            "warnings"
        ]);
    });

    it("rejects corrupted PNG with HTTP 400 before calling Gemini and cleans up temp file", async () => {
        let geminiCalled = false;
        lastUploadedFilePath = "";
        nextExtractFn = async () => {
            geminiCalled = true;
            return {};
        };

        const truncatedPng = Buffer.from([
            0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00
        ]);
        const formData = new FormData();
        formData.append(
            "document",
            new File([truncatedPng], "corrupted.png", { type: "image/png" })
        );

        const res = await fetch(`${baseUrl}/api/v1/extract`, {
            method: "POST",
            body: formData
        });
        const body = await res.json();

        assert.equal(res.status, 400);
        assert.equal(body.success, false);
        assert.equal(geminiCalled, false);
        assert.equal(fs.existsSync(lastUploadedFilePath), false);
    });
});
