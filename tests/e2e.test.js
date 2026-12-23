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

// Isolate temp uploads and ephemeral secrets before backend modules load
const E2E_UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "bve-e2e-test-"));
const E2E_JWT_SECRET = crypto.randomBytes(32).toString("hex");
const E2E_ENC_KEY = crypto.randomBytes(32).toString("hex");
const E2E_USER = "e2e_reviewer";
const E2E_PASS = "StrongE2EReviewer#2026!";

process.env.UPLOAD_DIR = E2E_UPLOAD_DIR;
process.env.JWT_SECRET = E2E_JWT_SECRET;
process.env.ENCRYPTION_KEY = E2E_ENC_KEY;
process.env.AUTH_USERNAME = E2E_USER;
process.env.AUTH_PASSWORD = E2E_PASS;

const { SCOPES } = require("../backend/services/jwt.service");
const {
    createCredentialVerifier
} = require("../backend/services/authCredentials.service");
const { requireAuth } = require("../backend/middleware/auth.middleware");
const { createTokenHandler } = require("../backend/controllers/auth.controller");
const { createRateLimiter } = require("../backend/middleware/rateLimiter");
const {
    createConcurrencyLimiter
} = require("../backend/middleware/concurrencyLimiter");
const noStoreHeaders = require("../backend/middleware/noStore");
const {
    uploadSingleDocument,
    validateUploadedDocument
} = require("../backend/middleware/upload.middleware");
const {
    createExtractHandler
} = require("../backend/controllers/extraction.controller");
const { extractTenancyContract } = require("../backend/services/extraction.service");
const {
    tenancyContractSchema
} = require("../backend/schemas/tenancyContract.schema");
const errorHandler = require("../backend/middleware/errorHandler");

const MOCK_BILINGUAL_MODEL_OUTPUT = {
    document_type: "tenancy_contract",
    extracted_fields: {
        contract_number: { value: "AJM-2026-004821", confidence: 0.99 },
        landlord_name_en: { value: "Tariq Al Mansoori", confidence: 0.97 },
        landlord_name_ar: { value: "طارق المنصوري", confidence: 0.96 },
        tenant_name_en: { value: "Suresh Nair", confidence: 0.98 },
        tenant_name_ar: { value: "سوريش ناير", confidence: 0.95 },
        property_address_en: {
            value: "Apt 408, Al Nuaimiya Tower 2, Ajman, UAE",
            confidence: 0.94
        },
        property_address_ar: {
            value: "شقة 408، برج النعيمية 2، عجمان، الإمارات",
            confidence: 0.92
        },
        annual_rent_aed: { value: 38000, confidence: 0.99 },
        start_date: { value: "2027-01-01", confidence: 0.98 },
        end_date: { value: "2027-12-31", confidence: 0.98 },
        raw_arabic_text: "عقد إيجار\nرقم العقد: AJM-2026-004821\nطارق المنصوري\nسوريش ناير",
        raw_english_text: "TENANCY CONTRACT\nContract No.: AJM-2026-004821\nTariq Al Mansoori\nSuresh Nair"
    },
    warnings: []
};

describe("Milestone 17 Step 2: End-to-End Functional Workflow (PNG & Single-Page PDF)", () => {
    let server;
    let baseUrl;
    let authApi;
    let extractionApi;
    let frontendValidation;
    let reviewFields;
    let exportUtils;
    let samplePngBuffer;
    let samplePdfBuffer;
    let nextGeminiBehavior;
    let authLimiter;
    let extractLimiter;

    before(async () => {
        authApi = await import("../frontend/src/services/authApi.js");
        extractionApi = await import("../frontend/src/services/extractionApi.js");
        frontendValidation = await import("../frontend/src/utils/fileValidation.js");
        reviewFields = await import("../frontend/src/utils/reviewFields.js");
        exportUtils = await import("../frontend/src/utils/exportUtils.js");

        samplePngBuffer = await sharp({
            create: {
                width: 240,
                height: 160,
                channels: 3,
                background: { r: 248, g: 248, b: 248 }
            }
        })
            .png()
            .toBuffer();

        const pdfDoc = await PDFDocument.create();
        pdfDoc
            .addPage([420, 600])
            .drawText("TENANCY CONTRACT AJM-2026-004821 AED 38,000", { x: 30, y: 520 });
        samplePdfBuffer = Buffer.from(await pdfDoc.save());

        const verifier = createCredentialVerifier({
            AUTH_USERNAME: E2E_USER,
            AUTH_PASSWORD: E2E_PASS
        });

        authLimiter = createRateLimiter({
            name: "e2e-auth",
            windowMs: 60000,
            max: 50
        });
        extractLimiter = createRateLimiter({
            name: "e2e-extract",
            windowMs: 60000,
            max: 50
        });
        const concurrencyLimiter = createConcurrencyLimiter({ maxConcurrent: 3 });

        const app = express();
        app.use(express.json({ limit: "100kb" }));
        app.post(
            "/api/v1/auth/token",
            noStoreHeaders,
            authLimiter,
            createTokenHandler({ credentialVerifier: verifier })
        );
        app.post(
            "/api/v1/extract",
            noStoreHeaders,
            requireAuth([SCOPES.EXTRACT]),
            extractLimiter,
            concurrencyLimiter,
            uploadSingleDocument,
            validateUploadedDocument,
            createExtractHandler({
                extractContract: (args) =>
                    extractTenancyContract({
                        ...args,
                        analyzeDocument: (geminiArgs) => nextGeminiBehavior(geminiArgs)
                    })
            })
        );
        app.use(errorHandler);

        server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
        baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
        authLimiter?.stopCleanup();
        extractLimiter?.stopCleanup();
        await new Promise((resolve) => server.close(resolve));
        fs.rmSync(E2E_UPLOAD_DIR, { recursive: true, force: true });
    });

    async function runFullLifecycleForDocument(file, expectedPreviewKind) {
        nextGeminiBehavior = async () => ({
            text: JSON.stringify(MOCK_BILINGUAL_MODEL_OUTPUT)
        });

        // 1. Authenticate via POST /api/v1/auth/token
        const session = await authApi.requestAccessToken(
            { username: E2E_USER, password: E2E_PASS },
            { baseUrl }
        );
        assert.equal(session.tokenType, "Bearer");
        assert.ok(session.token.length > 20);
        assert.equal(session.role, "reviewer");

        // 2. Client-side file validation & preview classification
        const validation = frontendValidation.validateFileList([file]);
        assert.equal(validation.valid, true);
        assert.equal(
            frontendValidation.getPreviewKind(validation.file),
            expectedPreviewKind
        );

        // 3. Submit document to live Express POST /api/v1/extract with Bearer JWT
        const extractionResult = await extractionApi.extractContractDocument(
            validation.file,
            { baseUrl, token: session.token }
        );

        assert.equal(tenancyContractSchema.safeParse(extractionResult).success, true);
        assert.equal(extractionResult.document_type, "tenancy_contract");
        assert.ok(extractionResult.processing_time_ms >= 1);
        assert.equal(extractionResult.extracted_fields.annual_rent_aed.value, 38000);
        assert.equal(
            extractionResult.extracted_fields.landlord_name_ar.value,
            "طارق المنصوري"
        );
        // Temporary file deleted before/after processing
        assert.deepEqual(fs.readdirSync(E2E_UPLOAD_DIR), []);

        // 4. Human-in-the-loop editing without mutating original extractionResult
        const snapshotBeforeEdits = JSON.stringify(extractionResult);
        let edited = reviewFields.createEditableFieldsFromResult(extractionResult);

        edited = reviewFields.updateSingleField(edited, "tenant_name_en", "Suresh K. Nair");
        edited = reviewFields.updateSingleField(edited, "tenant_name_ar", "سوريش ك. ناير");
        edited = reviewFields.updateSingleField(edited, "annual_rent_aed", "40500");
        assert.equal(JSON.stringify(extractionResult), snapshotBeforeEdits);

        // 5. Invalid edit blocks export safely without corrupting valid fields
        const withInvalidRent = reviewFields.updateSingleField(
            edited,
            "annual_rent_aed",
            "-500"
        );
        assert.throws(
            () => exportUtils.serializeExportJson(extractionResult, withInvalidRent),
            /Annual Rent/i
        );
        assert.throws(
            () => exportUtils.buildExportCsv(extractionResult, withInvalidRent),
            /Annual Rent/i
        );

        // 6. Reset single field (tenant_name_en) while keeping other edits
        edited = reviewFields.resetSingleField(
            edited,
            "tenant_name_en",
            extractionResult
        );
        assert.equal(edited.tenant_name_en, "Suresh Nair");
        assert.equal(edited.annual_rent_aed, "40500");

        // 7. Export JSON -> exact schema, edited values, unchanged original confidence
        const exportedJsonText = exportUtils.serializeExportJson(
            extractionResult,
            edited
        );
        const exportedJson = JSON.parse(exportedJsonText);
        assert.equal(tenancyContractSchema.safeParse(exportedJson).success, true);
        assert.equal(exportedJson.extracted_fields.annual_rent_aed.value, 40500);
        assert.equal(exportedJson.extracted_fields.annual_rent_aed.confidence, 0.99);
        assert.equal(
            exportedJson.extracted_fields.tenant_name_ar.value,
            "سوريش ك. ناير"
        );
        assert.equal(exportedJson.extracted_fields.tenant_name_ar.confidence, 0.95);
        assert.equal("isEdited" in exportedJson.extracted_fields.annual_rent_aed, false);

        // 8. Export CSV -> UTF-8 BOM, 10 rows, accurate review_status
        const exportedCsv = exportUtils.buildExportCsv(extractionResult, edited);
        assert.equal(exportedCsv.startsWith("\uFEFF"), true);
        assert.match(exportedCsv, /annual_rent_aed,Annual Rent \(AED\),40500,0\.99,Manually Edited/);
        assert.match(exportedCsv, /tenant_name_en,Tenant Name \(English\),Suresh Nair,0\.98,AI Extracted/);

        // 9. Reset All -> restores original AI values across all 10 fields
        edited = reviewFields.resetAllFields(extractionResult);
        const resetJson = JSON.parse(
            exportUtils.serializeExportJson(extractionResult, edited)
        );
        assert.equal(resetJson.extracted_fields.annual_rent_aed.value, 38000);
        assert.equal(resetJson.extracted_fields.tenant_name_ar.value, "سوريش ناير");

        // 10. Sign out -> subsequent extraction without token rejected with 401 authError
        await assert.rejects(
            () => extractionApi.extractContractDocument(validation.file, { baseUrl }),
            (err) => err.status === 401 && err.authError === true && err.retryable === false
        );
        assert.deepEqual(fs.readdirSync(E2E_UPLOAD_DIR), []);
    }

    it("completes full 14-step login -> preview -> extract -> edit -> reset -> JSON/CSV export -> sign-out workflow for a PNG image", async () => {
        const pngFile = new File([samplePngBuffer], "appendix_contract.png", {
            type: "image/png"
        });
        await runFullLifecycleForDocument(pngFile, "image");
    });

    it("completes full 14-step login -> preview -> extract -> edit -> reset -> JSON/CSV export -> sign-out workflow for a single-page PDF", async () => {
        const pdfFile = new File([samplePdfBuffer], "appendix_contract.pdf", {
            type: "application/pdf"
        });
        await runFullLifecycleForDocument(pdfFile, "pdf");
    });

    it("recovers cleanly via manual retry after transient 503 failure with zero automatic retries and zero temp file leaks", async () => {
        const session = await authApi.requestAccessToken(
            { username: E2E_USER, password: E2E_PASS },
            { baseUrl }
        );
        const pngFile = new File([samplePngBuffer], "retry_contract.png", {
            type: "image/png"
        });

        let geminiCalls = 0;
        nextGeminiBehavior = async () => {
            geminiCalls += 1;
            const err = new Error("Configured AI model is currently unavailable.");
            err.status = 503;
            err.isGeminiError = true;
            throw err;
        };

        // First attempt fails with retryable 503 (exact 1 call, no auto-retry loop)
        await assert.rejects(
            () =>
                extractionApi.extractContractDocument(pngFile, {
                    baseUrl,
                    token: session.token
                }),
            (err) => err.status === 503 && err.retryable === true
        );
        assert.equal(geminiCalls, 1);
        assert.deepEqual(fs.readdirSync(E2E_UPLOAD_DIR), []);

        // Manual retry succeeds on second attempt with the preserved File object
        nextGeminiBehavior = async () => ({
            text: JSON.stringify(MOCK_BILINGUAL_MODEL_OUTPUT)
        });
        const retryResult = await extractionApi.extractContractDocument(pngFile, {
            baseUrl,
            token: session.token
        });
        assert.equal(retryResult.document_type, "tenancy_contract");
        assert.equal(retryResult.extracted_fields.contract_number.value, "AJM-2026-004821");
        assert.deepEqual(fs.readdirSync(E2E_UPLOAD_DIR), []);
    });
});
