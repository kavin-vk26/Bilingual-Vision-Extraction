const { describe, it, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");

// Isolate temp uploads and provide valid ephemeral test secrets before env.js loads
const TEST_UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "bve-security-test-"));
process.env.UPLOAD_DIR = TEST_UPLOAD_DIR;
process.env.JWT_SECRET = crypto.randomBytes(32).toString("hex");
process.env.ENCRYPTION_KEY = crypto.randomBytes(32).toString("hex");
process.env.AUTH_USERNAME = "demo_reviewer";
process.env.AUTH_PASSWORD = "StrongDemoPassword!2026";
process.env.AUTH_SERVICE_USERNAME = "service_client";
process.env.AUTH_SERVICE_PASSWORD = "StrongServicePassword!2026#99";
process.env.TRUST_PROXY = "0";

const express = require("express");
const jwt = require("jsonwebtoken");
const { PDFDocument, PDFName } = require("pdf-lib");

after(() => {
    fs.rmSync(TEST_UPLOAD_DIR, { recursive: true, force: true });
});

const {
    parseTrustProxy,
    validateJwtSecret,
    validateEncryptionKeyHex,
    validateSecurityConfig
} = require("../backend/config/env");
const { sanitizeLogMessage } = require("../backend/utils/logSanitizer");
const {
    SCOPES,
    REVIEWER_SCOPES,
    SERVICE_SCOPES,
    issueAccessToken,
    verifyAccessToken
} = require("../backend/services/jwt.service");
const {
    createCredentialVerifier
} = require("../backend/services/authCredentials.service");
const { requireAuth } = require("../backend/middleware/auth.middleware");
const { createTokenHandler } = require("../backend/controllers/auth.controller");
const {
    encryptText,
    decryptText,
    encryptJson,
    decryptJson,
    DEFAULT_AAD
} = require("../backend/services/encryption.service");
const {
    createExtractHandler
} = require("../backend/controllers/extraction.controller");
const {
    validateSinglePagePdfBuffer
} = require("../backend/utils/pdfValidation");
const { createRateLimiter } = require("../backend/middleware/rateLimiter");
const {
    createConcurrencyLimiter
} = require("../backend/middleware/concurrencyLimiter");
const { MAX_FILE_SIZE_BYTES } = require("../backend/config/env");
const appInstance = require("../backend/app");
const errorHandler = require("../backend/middleware/errorHandler");

function generateValidSecurityEnv(overrides = {}) {
    return {
        JWT_SECRET: crypto.randomBytes(32).toString("hex"),
        ENCRYPTION_KEY: crypto.randomBytes(32).toString("hex"),
        AUTH_USERNAME: "demo_reviewer",
        AUTH_PASSWORD: "StrongDemoPassword!2026",
        AUTH_SERVICE_USERNAME: "service_client",
        AUTH_SERVICE_PASSWORD: "StrongServicePassword!2026#99",
        TRUST_PROXY: "0",
        ...overrides
    };
}

describe("Milestone 16 Step 1: Security Environment Validation", () => {
    it("accepts cryptographically random JWT_SECRET and ENCRYPTION_KEY", () => {
        const env = generateValidSecurityEnv();
        const result = validateSecurityConfig(env);

        assert.equal(result.valid, true);
        assert.equal(result.serviceAuthEnabled, true);
    });

    it("rejects placeholder, short, and low-entropy JWT secrets without echoing secret values", () => {
        const placeholder = validateJwtSecret("replace_with_a_strong_random_secret_min_32_chars");
        assert.equal(placeholder.valid, false);
        assert.match(placeholder.reason, /placeholder/i);

        const tooShort = validateJwtSecret("aB3$xY9!kL2@pQ7");
        assert.equal(tooShort.valid, false);
        assert.match(tooShort.reason, /at least 32/i);

        const repeated = validateJwtSecret("a".repeat(64));
        assert.equal(repeated.valid, false);
        assert.match(repeated.reason, /entropy/i);
        assert.equal(repeated.reason.includes("aaaaaaaa"), false);
    });

    it("rejects malformed, wrong-length, all-zero, and low-entropy ENCRYPTION_KEY values", () => {
        const wrongLen = validateEncryptionKeyHex("abcdef123456");
        assert.equal(wrongLen.valid, false);
        assert.match(wrongLen.reason, /64 hexadecimal/i);

        const nonHex = validateEncryptionKeyHex("z".repeat(64));
        assert.equal(nonHex.valid, false);

        const allZero = validateEncryptionKeyHex("0".repeat(64));
        assert.equal(allZero.valid, false);
        assert.match(allZero.reason, /all-zero/i);

        const lowEntropy = validateEncryptionKeyHex("ab".repeat(32));
        assert.equal(lowEntropy.valid, false);
        assert.match(lowEntropy.reason, /entropy/i);

        const validHex = crypto.randomBytes(32).toString("hex");
        const valid = validateEncryptionKeyHex(validHex);
        assert.equal(valid.valid, true);
        assert.equal(valid.keyBuffer.length, 32);
    });

    it("rejects colliding demo and service usernames so encrypted-response scope stays isolated", () => {
        const env = generateValidSecurityEnv({
            AUTH_USERNAME: "shared_user",
            AUTH_SERVICE_USERNAME: "shared_user"
        });

        assert.throws(
            () => validateSecurityConfig(env),
            (err) => {
                assert.equal(err.code, "INVALID_SECURITY_CONFIG");
                assert.match(err.message, /distinct/i);
                assert.equal(err.message.includes(env.JWT_SECRET), false);
                assert.equal(err.message.includes(env.ENCRYPTION_KEY), false);
                assert.equal(err.message.includes(env.AUTH_PASSWORD), false);
                return true;
            }
        );
    });

    it("rejects TRUST_PROXY=true and parses safe hop counts or false", () => {
        assert.equal(parseTrustProxy("0"), false);
        assert.equal(parseTrustProxy("false"), false);
        assert.equal(parseTrustProxy("true"), false);
        assert.equal(parseTrustProxy("1"), 1);
        assert.equal(parseTrustProxy("loopback"), "loopback");

        const env = generateValidSecurityEnv({ TRUST_PROXY: "true" });
        assert.throws(
            () => validateSecurityConfig(env),
            /TRUST_PROXY=true is unsafe/i
        );
    });
});

describe("Milestone 16 Step 1: Log Sanitizer", () => {
    it("redacts Bearer tokens, JWTs, hex keys, base64 blobs, data URIs, and configured secrets", () => {
        const fakeSecret = crypto.randomBytes(32).toString("hex");
        const fakeJwt =
            "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJkZW1vX3Jldmlld2VyIn0.dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
        const fakeBase64 = "A".repeat(120);

        const raw = [
            `Auth failed for Bearer ${fakeJwt}`,
            `key=${fakeSecret}`,
            `payload=data:image/png;base64,${fakeBase64}`,
            `extra=${fakeBase64}`,
            "line1\r\nFAKE_LOG_ENTRY"
        ].join(" ");

        const sanitized = sanitizeLogMessage(raw, {
            envSource: { JWT_SECRET: fakeSecret },
            maxLength: 500
        });

        assert.equal(sanitized.includes(fakeJwt), false);
        assert.equal(sanitized.includes(fakeSecret), false);
        assert.equal(sanitized.includes(fakeBase64), false);
        assert.equal(sanitized.includes("\n"), false);
        assert.equal(sanitized.includes("\r"), false);
        assert.match(sanitized, /\[REDACTED/);
    });
});

function startTempServer(app) {
    return new Promise((resolve) => {
        const server = app.listen(0, "127.0.0.1", () => {
            const { port } = server.address();
            resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
        });
    });
}

function stopTempServer(server) {
    return new Promise((resolve) => server.close(resolve));
}

describe("Milestone 16 Step 2: JWT Authentication & Scoped Authorization", () => {
    const jwtSecret = crypto.randomBytes(32).toString("hex");
    const jwtOpts = {
        secret: jwtSecret,
        issuer: "bilingual-vision-extraction",
        audience: "bilingual-vision-api"
    };

    it("issues and verifies a valid HS256 JWT with issuer, audience, subject, and scopes", () => {
        const issued = issueAccessToken(
            { subject: "demo_reviewer", role: "reviewer", scopes: REVIEWER_SCOPES },
            { ...jwtOpts, expiresIn: "15m" }
        );

        assert.equal(issued.tokenType, "Bearer");
        assert.deepEqual(issued.scopes, REVIEWER_SCOPES);

        const verified = verifyAccessToken(issued.token, jwtOpts);
        assert.equal(verified.subject, "demo_reviewer");
        assert.equal(verified.role, "reviewer");
        assert.deepEqual(verified.scopes, REVIEWER_SCOPES);
    });

    it("rejects expired, invalid-signature, wrong-algorithm, and wrong-issuer/audience JWTs", () => {
        const expiredToken = jwt.sign(
            { role: "reviewer", scope: REVIEWER_SCOPES.join(" ") },
            jwtSecret,
            {
                algorithm: "HS256",
                subject: "demo_reviewer",
                issuer: jwtOpts.issuer,
                audience: jwtOpts.audience,
                expiresIn: -10
            }
        );

        assert.throws(
            () => verifyAccessToken(expiredToken, jwtOpts),
            (err) => err.status === 401 && err.code === "TOKEN_EXPIRED"
        );

        const otherSecret = crypto.randomBytes(32).toString("hex");
        const wrongSig = issueAccessToken(
            { subject: "demo_reviewer", role: "reviewer", scopes: REVIEWER_SCOPES },
            { ...jwtOpts, secret: otherSecret }
        ).token;
        assert.throws(
            () => verifyAccessToken(wrongSig, jwtOpts),
            (err) => err.status === 401 && err.code === "INVALID_TOKEN"
        );

        const wrongAlg = jwt.sign(
            { role: "reviewer", scope: REVIEWER_SCOPES.join(" ") },
            jwtSecret,
            {
                algorithm: "HS384",
                subject: "demo_reviewer",
                issuer: jwtOpts.issuer,
                audience: jwtOpts.audience,
                expiresIn: "5m"
            }
        );
        assert.throws(
            () => verifyAccessToken(wrongAlg, jwtOpts),
            (err) => err.status === 401 && err.code === "INVALID_TOKEN"
        );

        const wrongIssuer = issueAccessToken(
            { subject: "demo_reviewer", role: "reviewer", scopes: REVIEWER_SCOPES },
            { ...jwtOpts, issuer: "other-issuer" }
        ).token;
        assert.throws(
            () => verifyAccessToken(wrongIssuer, jwtOpts),
            (err) => err.status === 401 && err.code === "INVALID_TOKEN"
        );
    });

    it("enforces 401 for missing/invalid JWT and 403 for valid JWT lacking required scope", async () => {
        const testEnv = generateValidSecurityEnv({ JWT_SECRET: jwtSecret });
        const verifier = createCredentialVerifier(testEnv);

        const app = express();
        app.use(express.json());
        app.post(
            "/api/v1/auth/token",
            createTokenHandler({ credentialVerifier: verifier, tokenOptions: jwtOpts })
        );
        app.get(
            "/api/v1/protected-extract",
            requireAuth([SCOPES.EXTRACT], jwtOpts),
            (req, res) => res.json({ ok: true, subject: req.auth.subject })
        );
        app.get(
            "/api/v1/protected-encrypted",
            requireAuth([SCOPES.EXTRACT_ENCRYPTED], jwtOpts),
            (req, res) => res.json({ ok: true, role: req.auth.role })
        );
        app.use(errorHandler);

        const { server, baseUrl } = await startTempServer(app);
        try {
            // 1. Missing token -> 401
            const noAuth = await fetch(`${baseUrl}/api/v1/protected-extract`);
            assert.equal(noAuth.status, 401);

            // 2. Invalid login (different-length username & wrong password) -> 401
            const badLogin = await fetch(`${baseUrl}/api/v1/auth/token`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ username: "x", password: "wrong" })
            });
            assert.equal(badLogin.status, 401);
            assert.equal(badLogin.headers.get("cache-control"), "no-store");

            // 3. Normal reviewer login -> gets standard scopes, NOT encrypted scope
            const reviewerLogin = await fetch(`${baseUrl}/api/v1/auth/token`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    username: testEnv.AUTH_USERNAME,
                    password: testEnv.AUTH_PASSWORD
                })
            });
            assert.equal(reviewerLogin.status, 200);
            const reviewerData = await reviewerLogin.json();
            assert.equal(reviewerData.role, "reviewer");
            assert.equal(reviewerData.scopes.includes(SCOPES.EXTRACT), true);
            assert.equal(reviewerData.scopes.includes(SCOPES.EXTRACT_ENCRYPTED), false);

            // Reviewer accesses standard extract -> 200
            const okExtract = await fetch(`${baseUrl}/api/v1/protected-extract`, {
                headers: { Authorization: `Bearer ${reviewerData.token}` }
            });
            assert.equal(okExtract.status, 200);

            // Reviewer tries encrypted-only scope -> 403 Forbidden
            const forbiddenEncrypted = await fetch(`${baseUrl}/api/v1/protected-encrypted`, {
                headers: { Authorization: `Bearer ${reviewerData.token}` }
            });
            assert.equal(forbiddenEncrypted.status, 403);

            // 4. Service client login -> gets documents:extract:encrypted -> 200
            const serviceLogin = await fetch(`${baseUrl}/api/v1/auth/token`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    username: testEnv.AUTH_SERVICE_USERNAME,
                    password: testEnv.AUTH_SERVICE_PASSWORD
                })
            });
            assert.equal(serviceLogin.status, 200);
            const serviceData = await serviceLogin.json();
            assert.equal(serviceData.role, "service");
            assert.deepEqual(serviceData.scopes, SERVICE_SCOPES);

            const okEncrypted = await fetch(`${baseUrl}/api/v1/protected-encrypted`, {
                headers: { Authorization: `Bearer ${serviceData.token}` }
            });
            assert.equal(okEncrypted.status, 200);
        } finally {
            await stopTempServer(server);
        }
    });
});

describe("Milestone 16 Step 2: AES-256-GCM Encryption & Scoped Extraction Envelopes", () => {
    const keyHex = crypto.randomBytes(32).toString("hex");
    const otherKeyHex = crypto.randomBytes(32).toString("hex");

    const samplePayload = {
        document_type: "tenancy_contract",
        processing_time_ms: 420,
        extracted_fields: {
            contract_number: { value: "AJM-2026-004821", confidence: 0.99 },
            landlord_name_en: { value: "Tariq Al Mansoori", confidence: 0.98 },
            landlord_name_ar: { value: "طارق المنصوري", confidence: 0.97 },
            tenant_name_en: { value: "Suresh Nair", confidence: 0.98 },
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
            start_date: { value: "2027-01-01", confidence: 0.99 },
            end_date: { value: "2027-12-31", confidence: 0.99 },
            raw_arabic_text: "عقد إيجار",
            raw_english_text: "TENANCY CONTRACT"
        },
        warnings: []
    };

    it("encrypts and decrypts bilingual JSON payloads with unique random IVs per call", () => {
        const env1 = encryptJson(samplePayload, { keyHex });
        const env2 = encryptJson(samplePayload, { keyHex });

        assert.equal(env1.encrypted, true);
        assert.equal(env1.algorithm, "aes-256-gcm");
        assert.equal(env1.version, 1);
        assert.equal(Buffer.from(env1.iv, "base64").length, 12);
        assert.equal(Buffer.from(env1.authTag, "base64").length, 16);
        assert.notEqual(env1.iv, env2.iv);
        assert.notEqual(env1.ciphertext, env2.ciphertext);
        assert.equal(env1.ciphertext.includes("Tariq"), false);

        const decrypted = decryptJson(env1, { keyHex, expectedAad: DEFAULT_AAD });
        assert.deepEqual(decrypted, samplePayload);
    });

    it("rejects invalid key lengths, tampered ciphertext, tampered authTag, tampered AAD, and wrong key", () => {
        assert.throws(
            () => encryptText("sensitive", { keyHex: "abcd1234" }),
            (err) => err.code === "INVALID_ENCRYPTION_KEY"
        );

        const envelope = encryptJson(samplePayload, { keyHex });

        // Tampered ciphertext (flip 1 byte)
        const ctBytes = Buffer.from(envelope.ciphertext, "base64");
        ctBytes[0] ^= 0xff;
        assert.throws(
            () => decryptJson({ ...envelope, ciphertext: ctBytes.toString("base64") }, { keyHex }),
            (err) => err.code === "DECRYPTION_AUTH_FAILED"
        );

        // Tampered authTag (flip 1 byte)
        const tagBytes = Buffer.from(envelope.authTag, "base64");
        tagBytes[0] ^= 0xff;
        assert.throws(
            () => decryptJson({ ...envelope, authTag: tagBytes.toString("base64") }, { keyHex }),
            (err) => err.code === "DECRYPTION_AUTH_FAILED"
        );

        // Tampered AAD
        assert.throws(
            () => decryptJson({ ...envelope, aad: "other:v1" }, { keyHex }),
            (err) => err.code === "DECRYPTION_AUTH_FAILED"
        );

        // Wrong decryption key
        assert.throws(
            () => decryptJson(envelope, { keyHex: otherKeyHex }),
            (err) => err.code === "DECRYPTION_AUTH_FAILED"
        );
    });

    it("enforces documents:extract:encrypted scope on X-Encrypted-Response: true while keeping default JSON verbatim", async () => {
        const jwtSecret = crypto.randomBytes(32).toString("hex");
        const jwtOpts = {
            secret: jwtSecret,
            issuer: "bilingual-vision-extraction",
            audience: "bilingual-vision-api"
        };

        let extractCalls = 0;
        const createdFiles = [];

        const createTempPdf = () => {
            const filePath = path.join(TEST_UPLOAD_DIR, `${crypto.randomUUID()}.pdf`);
            fs.writeFileSync(filePath, Buffer.from("%PDF-1.4\n%%EOF\n"));
            createdFiles.push(filePath);
            return filePath;
        };

        const app = express();
        const handler = createExtractHandler({
            extractContract: async () => {
                extractCalls += 1;
                return samplePayload;
            },
            encryptPayload: (data, opts) => encryptJson(data, { ...opts, keyHex })
        });

        app.post(
            "/test-extract",
            requireAuth([SCOPES.EXTRACT], jwtOpts),
            (req, res, next) => {
                req.file = {
                    path: createTempPdf(),
                    mimetype: "application/pdf",
                    originalname: "sample.pdf",
                    size: 16
                };
                req.fileValidation = { detectedMimeType: "application/pdf" };
                next();
            },
            handler
        );
        app.use(errorHandler);

        const reviewerToken = issueAccessToken(
            { subject: "demo_reviewer", role: "reviewer", scopes: REVIEWER_SCOPES },
            jwtOpts
        ).token;
        const serviceToken = issueAccessToken(
            { subject: "service_client", role: "service", scopes: SERVICE_SCOPES },
            jwtOpts
        ).token;

        const { server, baseUrl } = await startTempServer(app);
        try {
            // 1. Normal reviewer without header -> exact assessment JSON verbatim
            const normalRes = await fetch(`${baseUrl}/test-extract`, {
                method: "POST",
                headers: { Authorization: `Bearer ${reviewerToken}` }
            });
            assert.equal(normalRes.status, 200);
            assert.equal(normalRes.headers.get("cache-control"), "no-store");
            assert.deepEqual(await normalRes.json(), samplePayload);
            assert.equal(extractCalls, 1);

            // 2. Normal reviewer requesting X-Encrypted-Response: true -> 403 BEFORE Gemini
            const forbiddenRes = await fetch(`${baseUrl}/test-extract`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${reviewerToken}`,
                    "X-Encrypted-Response": "true"
                }
            });
            assert.equal(forbiddenRes.status, 403);
            assert.equal(extractCalls, 1);

            // 3. Authorized service client requesting X-Encrypted-Response: true -> AES-256-GCM envelope
            const encryptedRes = await fetch(`${baseUrl}/test-extract`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${serviceToken}`,
                    "X-Encrypted-Response": "true"
                }
            });
            assert.equal(encryptedRes.status, 200);
            assert.equal(encryptedRes.headers.get("cache-control"), "no-store");
            const envelope = await encryptedRes.json();
            assert.equal(envelope.encrypted, true);
            assert.equal(envelope.algorithm, "aes-256-gcm");
            assert.deepEqual(
                decryptJson(envelope, { keyHex, expectedAad: DEFAULT_AAD }),
                samplePayload
            );
            assert.equal(extractCalls, 2);

            // Confirm every temporary file (including the 403 rejected request) was cleaned up
            for (const filePath of createdFiles) {
                assert.equal(fs.existsSync(filePath), false);
            }
        } finally {
            await stopTempServer(server);
        }
    });
});

async function buildSamplePdfBuffer(pageCount = 1, { encrypted = false } = {}) {
    const pdfDoc = await PDFDocument.create();
    for (let i = 0; i < pageCount; i += 1) {
        const page = pdfDoc.addPage([400, 600]);
        page.drawText(`Synthetic Tenancy Contract Page ${i + 1}`, { x: 40, y: 520 });
    }

    if (encrypted) {
        const encryptDict = pdfDoc.context.obj({
            Filter: PDFName.of("Standard"),
            V: 1,
            R: 2,
            O: pdfDoc.context.obj("01234567890123456789012345678901"),
            U: pdfDoc.context.obj("01234567890123456789012345678901"),
            P: -44
        });
        pdfDoc.context.trailerInfo.Encrypt = pdfDoc.context.register(encryptDict);
    }

    const bytes = await pdfDoc.save();
    return Buffer.from(bytes);
}

describe("Milestone 16 Step 4: PDF Validation & Full Upload Security Matrix", () => {
    it("accepts valid single-page PDF and rejects multipage, malformed, and encrypted PDFs via pdf-lib", async () => {
        const singlePage = await buildSamplePdfBuffer(1);
        const multiPage = await buildSamplePdfBuffer(3);
        const encryptedPdf = await buildSamplePdfBuffer(1, { encrypted: true });
        const malformedPdf = Buffer.from("%PDF-1.7\n1 0 obj\n<<broken>>\n%%EOF\n");

        const ok = await validateSinglePagePdfBuffer(singlePage);
        assert.equal(ok.valid, true);
        assert.equal(ok.pageCount, 1);

        const multiRes = await validateSinglePagePdfBuffer(multiPage);
        assert.equal(multiRes.valid, false);
        assert.equal(multiRes.code, "PDF_MULTIPAGE");
        assert.equal(multiRes.pageCount, 3);

        const encRes = await validateSinglePagePdfBuffer(encryptedPdf);
        assert.equal(encRes.valid, false);
        assert.equal(encRes.code, "PDF_ENCRYPTED");

        const malRes = await validateSinglePagePdfBuffer(malformedPdf);
        assert.equal(malRes.valid, false);
        assert.equal(malRes.code, "PDF_MALFORMED");
    });

    it("enforces upload security matrix on live protected POST /api/v1/upload and cleans up all temp files", async () => {
        const validToken = issueAccessToken(
            { subject: "upload_tester", role: "reviewer", scopes: REVIEWER_SCOPES }
        ).token;

        const singlePdf = await buildSamplePdfBuffer(1);
        const multiPdf = await buildSamplePdfBuffer(2);
        const encryptedPdf = await buildSamplePdfBuffer(1, { encrypted: true });
        const malformedPdf = Buffer.from("%PDF-1.7\nnot valid xref\n");
        const corruptedPng = Buffer.from([
            0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00
        ]);

        const { server, baseUrl } = await startTempServer(appInstance);
        try {
            // Public health remains accessible without JWT
            const healthRes = await fetch(`${baseUrl}/api/v1/health`);
            assert.equal(healthRes.status, 200);

            // Unauthenticated upload/extract/vision -> 401
            for (const route of ["/api/v1/upload", "/api/v1/extract", "/api/v1/vision/analyze"]) {
                const unauth = await fetch(`${baseUrl}${route}`, { method: "POST" });
                assert.equal(unauth.status, 401, `Expected 401 for unauthenticated ${route}`);
                assert.equal(unauth.headers.get("cache-control"), "no-store");
            }

            const upload = async (formData) =>
                fetch(`${baseUrl}/api/v1/upload`, {
                    method: "POST",
                    headers: { Authorization: `Bearer ${validToken}` },
                    body: formData
                });

            // 1. Valid single-page PDF -> 200
            let fd = new FormData();
            fd.append("document", new File([singlePdf], "single.pdf", { type: "application/pdf" }));
            let res = await upload(fd);
            assert.equal(res.status, 200);

            // 2. Multi-page PDF -> 400
            fd = new FormData();
            fd.append("document", new File([multiPdf], "multi.pdf", { type: "application/pdf" }));
            res = await upload(fd);
            assert.equal(res.status, 400);
            assert.match((await res.json()).message, /single-page/i);

            // 3. Encrypted PDF -> 400
            fd = new FormData();
            fd.append("document", new File([encryptedPdf], "locked.pdf", { type: "application/pdf" }));
            res = await upload(fd);
            assert.equal(res.status, 400);
            assert.match((await res.json()).message, /encrypted|password/i);

            // 4. Malformed PDF -> 400
            fd = new FormData();
            fd.append("document", new File([malformedPdf], "broken.pdf", { type: "application/pdf" }));
            res = await upload(fd);
            assert.equal(res.status, 400);

            // 5. Unsupported extension -> 415
            fd = new FormData();
            fd.append("document", new File([Buffer.from("MZ...")], "bad.exe", { type: "application/octet-stream" }));
            res = await upload(fd);
            assert.equal(res.status, 415);

            // 6. MIME / extension mismatch -> 415
            fd = new FormData();
            fd.append("document", new File([singlePdf], "wrong.png", { type: "application/pdf" }));
            res = await upload(fd);
            assert.equal(res.status, 415);

            // 7. Invalid magic bytes -> 400
            fd = new FormData();
            fd.append("document", new File([Buffer.from("plain text")], "fake.pdf", { type: "application/pdf" }));
            res = await upload(fd);
            assert.equal(res.status, 400);

            // 8. Oversized file (> 5 MB) -> 413
            const huge = Buffer.concat([singlePdf, Buffer.alloc(MAX_FILE_SIZE_BYTES + 1024, 0x20)]);
            fd = new FormData();
            fd.append("document", new File([huge], "huge.pdf", { type: "application/pdf" }));
            res = await upload(fd);
            assert.equal(res.status, 413);

            // 9. Multiple files in one request -> 400
            fd = new FormData();
            fd.append("document", new File([singlePdf], "one.pdf", { type: "application/pdf" }));
            fd.append("document", new File([singlePdf], "two.pdf", { type: "application/pdf" }));
            res = await upload(fd);
            assert.equal(res.status, 400);

            // 10. Corrupted image -> 400
            fd = new FormData();
            fd.append("document", new File([corruptedPng], "broken.png", { type: "image/png" }));
            res = await upload(fd);
            assert.equal(res.status, 400);

            // Confirm zero temporary files remain on disk after all successes and failures
            assert.deepEqual(fs.readdirSync(TEST_UPLOAD_DIR), []);
        } finally {
            await stopTempServer(server);
        }
    });
});

describe("Milestone 16 Step 4: API Security (Rate Limit, TRUST_PROXY Anti-Spoofing, Concurrency, Headers & Log Safety)", () => {
    it("enforces rate limiting and proves forged X-Forwarded-For headers cannot bypass limits when TRUST_PROXY=0", async () => {
        const app = express();
        app.set("trust proxy", false); // TRUST_PROXY=0

        const strictLimiter = createRateLimiter({
            name: "auth-spoof-test",
            windowMs: 60000,
            max: 2,
            keyGenerator: (req) => `ip:${req.ip || req.socket?.remoteAddress || "unknown"}`,
            message: "Too many authentication attempts."
        });

        app.post("/auth", strictLimiter, (req, res) => res.status(200).json({ ok: true }));

        const { server, baseUrl } = await startTempServer(app);
        try {
            const spoofedIps = ["198.51.100.1", "198.51.100.2", "198.51.100.3"];

            const r1 = await fetch(`${baseUrl}/auth`, {
                method: "POST",
                headers: { "X-Forwarded-For": spoofedIps[0] }
            });
            assert.equal(r1.status, 200);
            assert.equal(r1.headers.get("ratelimit-limit"), "2");
            assert.equal(r1.headers.get("ratelimit-remaining"), "1");

            const r2 = await fetch(`${baseUrl}/auth`, {
                method: "POST",
                headers: { "X-Forwarded-For": spoofedIps[1] }
            });
            assert.equal(r2.status, 200);
            assert.equal(r2.headers.get("ratelimit-remaining"), "0");

            // Third request with a brand-new forged X-Forwarded-For MUST still hit 429
            const r3 = await fetch(`${baseUrl}/auth`, {
                method: "POST",
                headers: { "X-Forwarded-For": spoofedIps[2] }
            });
            assert.equal(r3.status, 429);
            assert.ok(Number(r3.headers.get("retry-after")) >= 1);
            assert.match((await r3.json()).message, /Too many authentication attempts/i);
        } finally {
            strictLimiter.stopCleanup();
            await stopTempServer(server);
        }
    });

    it("caps concurrent extractions with 503 and releases slots cleanly after completion", async () => {
        const app = express();
        const limiter = createConcurrencyLimiter({ maxConcurrent: 1 });
        let releaseFirst;

        app.get("/slow", limiter, async (req, res) => {
            await new Promise((resolve) => {
                releaseFirst = resolve;
            });
            res.json({ done: true });
        });

        const { server, baseUrl } = await startTempServer(app);
        try {
            const firstPromise = fetch(`${baseUrl}/slow`);
            await new Promise((resolve) => setTimeout(resolve, 30));

            // Second concurrent call hits 503 with Retry-After
            const secondRes = await fetch(`${baseUrl}/slow`);
            assert.equal(secondRes.status, 503);
            assert.equal(secondRes.headers.get("retry-after"), "5");

            releaseFirst();
            const firstRes = await firstPromise;
            assert.equal(firstRes.status, 200);
            assert.equal(limiter.getInFlightCount(), 0);
        } finally {
            await stopTempServer(server);
        }
    });

    it("verifies hardened Helmet headers, production-only HSTS, CORS, production error masking, and redacted logs", async () => {
        const prodApp = appInstance.createApp({ nodeEnv: "production", trustProxy: false });
        const { server, baseUrl } = await startTempServer(prodApp);

        try {
            const res = await fetch(`${baseUrl}/api/v1/health`, {
                headers: { Origin: "http://localhost:5173" }
            });
            assert.equal(res.status, 200);
            assert.equal(res.headers.get("x-powered-by"), null);
            assert.equal(res.headers.get("x-content-type-options"), "nosniff");
            assert.equal(res.headers.get("x-frame-options"), "DENY");
            assert.equal(res.headers.get("referrer-policy"), "no-referrer");
            assert.match(res.headers.get("content-security-policy") || "", /default-src 'none'/);
            assert.match(res.headers.get("strict-transport-security") || "", /max-age=31536000/);

            // Disallowed CORS origin -> 403
            const badCors = await fetch(`${baseUrl}/api/v1/health`, {
                headers: { Origin: "https://evil.example.com" }
            });
            assert.equal(badCors.status, 403);
        } finally {
            await stopTempServer(server);
        }

        // Verify errorHandler hides internals in production and redacts secrets from logs
        const errApp = express();
        const leakedKey = crypto.randomBytes(32).toString("hex");
        const leakedJwt =
            "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ0ZXN0In0.dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
        errApp.get("/boom", (req, res, next) => {
            next(new Error(`Boom Bearer ${leakedJwt} key=${leakedKey}`));
        });
        errApp.use(errorHandler);

        const loggedLines = [];
        const origConsoleError = console.error;
        const origNodeEnv = process.env.NODE_ENV;
        console.error = (...args) => loggedLines.push(args.join(" "));
        process.env.NODE_ENV = "production";

        const { server: errServer, baseUrl: errUrl } = await startTempServer(errApp);
        try {
            const res = await fetch(`${errUrl}/boom`);
            const body = await res.json();
            assert.equal(res.status, 500);
            assert.equal(body.message, "Internal server error");
            assert.equal(JSON.stringify(body).includes(leakedJwt), false);
            assert.equal(JSON.stringify(body).includes(leakedKey), false);

            const combinedLogs = loggedLines.join("\n");
            assert.equal(combinedLogs.includes(leakedJwt), false);
            assert.equal(combinedLogs.includes(leakedKey), false);
            assert.match(combinedLogs, /REDACTED/);
        } finally {
            console.error = origConsoleError;
            process.env.NODE_ENV = origNodeEnv;
            await stopTempServer(errServer);
        }
    });

    it("tests frontend authApi.js token exchange and extractionApi.js 401/403 Bearer handling", async () => {
        const authApi = await import("../frontend/src/services/authApi.js");
        const extractionApi = await import("../frontend/src/services/extractionApi.js");

        const session = await authApi.requestAccessToken(
            { username: "demo_reviewer", password: "StrongDemoPassword!2026" },
            {
                baseUrl: "http://localhost:5000",
                fetchImpl: async () => ({
                    ok: true,
                    status: 200,
                    async json() {
                        return {
                            success: true,
                            token: "jwt-demo-token",
                            tokenType: "Bearer",
                            expiresIn: "15m",
                            expiresAt: "2026-12-23T07:00:00.000Z",
                            role: "reviewer",
                            scopes: ["documents:upload", "documents:extract"]
                        };
                    }
                })
            }
        );
        assert.equal(session.token, "jwt-demo-token");
        assert.equal(session.username, "demo_reviewer");

        // 401 maps to authError=true so UI clears expired token and keeps selected file
        let sentAuthHeader = "";
        const sampleFile = new File([Buffer.from("x")], "c.png", { type: "image/png" });
        await assert.rejects(
            () =>
                extractionApi.extractContractDocument(sampleFile, {
                    baseUrl: "http://localhost:5000",
                    token: "expired-jwt",
                    fetchImpl: async (url, opts) => {
                        sentAuthHeader = opts.headers?.Authorization || "";
                        return {
                            ok: false,
                            status: 401,
                            async json() {
                                return { success: false, message: "Token expired" };
                            }
                        };
                    }
                }),
            (err) => err.status === 401 && err.authError === true && err.retryable === false
        );
        assert.equal(sentAuthHeader, "Bearer expired-jwt");
    });
});
