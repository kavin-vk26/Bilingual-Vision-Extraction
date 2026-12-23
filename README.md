# Bilingual Vision Extraction

An end-to-end AI document intelligence pipeline for extracting, reviewing, editing, and exporting structured information from bilingual **Arabic and English** UAE tenancy contracts, built with strict input validation, scoped JWT authentication, and AES-256-GCM authenticated payload encryption.

> **Privacy Notice:** Use only synthetic, publicly available, or redacted sample documents for testing and demos. Never upload real government IDs or real personal contracts to third-party APIs or commit them to Git.

---

## Technology Stack

- **Frontend:** React 19, Vite 6, plain responsive CSS (RTL/LTR bilingual layout, human-in-the-loop editing, schema-exact JSON & UTF-8 BOM CSV export)
- **Backend:** Node.js (CommonJS), Express 5, Helmet, CORS, Dotenv
- **File & Image Processing:** Multer (5 MB / single-file disk staging with immediate cleanup), `pdf-lib` (structural single-page / malformed / encrypted PDF validation), Sharp (EXIF orientation, aspect-preserving resize, conservative low-light enhancement, pixel-bomb limits)
- **Vision AI & Schema Validation:** Google Gemini Vision (`@google/genai`, default `gemini-3.5-flash-lite`) + Zod v4 strict schema validation
- **Security & Cryptography:** `jsonwebtoken` (HS256 pinned), Node.js built-in `node:crypto` (`scrypt` startup password hashing, `timingSafeEqual`, `AES-256-GCM` authenticated encryption)
- **Testing:** Node.js built-in test runner (`node:test` / `node:assert`)

---

## Architecture & Security Flow

```text
Browser (React + Vite)
  │  1. POST /api/v1/auth/token (runtime login -> short-lived JWT held in React memory only)
  │  2. POST /api/v1/extract  [HTTPS/TLS in production]
  │     Headers: Authorization: Bearer <jwt>
  ▼
Express Backend (Helmet + Strict CORS Allowlist + TRUST_PROXY=0 default)
  ├── Cache-Control: no-store
  ├── JWT Auth Middleware (HS256 pinned, iss/aud/exp/nbf, 401/403 scope check)
  ├── In-Memory Rate Limiter (429 + RateLimit-* + Retry-After)
  ├── Concurrency Limiter (503 when max in-flight extractions reached)
  ├── Multer (5 MB cap, 1 file, MIME+ext filter, UUID filename)
  ├── Magic-Byte Check (PDF/PNG/JPEG) + pdf-lib Single-Page / Non-Encrypted PDF Check
  ├── Sharp Preprocessing (25 MP limitInputPixels, EXIF rotate, <= 2048 px, conservative lighting)
  ├── Immediate Temp File Cleanup (deleted BEFORE external AI network call & on all error paths)
  ├── Gemini Vision API (in-memory Buffer -> inlineData, temperature=0, JSON schema)
  └── Zod Strict Validation (exact assessment schema, real calendar dates, null => confidence 0.0)
        ├── Default (Browser / Standard Clients): Verbatim Assessment JSON Schema
        └── Opt-In Service Clients (X-Encrypted-Response: true + documents:extract:encrypted scope):
              AES-256-GCM Envelope { iv (12B), authTag (16B), ciphertext, aad, version }
```

---

## Setup & Key Generation

### 1. Install Dependencies

```bash
npm install
npm --prefix frontend install
```

### 2. Generate Cryptographically Secure Secrets

Copy `.env.example` to `.env` in the project root (and `frontend/.env.example` to `frontend/.env` if customizing `VITE_API_BASE_URL`):

```bash
cp .env.example .env
```

Generate high-entropy 256-bit keys for `JWT_SECRET` and `ENCRYPTION_KEY` using Node.js `crypto.randomBytes`:

```bash
node -e "console.log('JWT_SECRET=' + require('crypto').randomBytes(32).toString('hex')); console.log('ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'));"
```

Fill in your local `.env` (never commit `.env`):
- `JWT_SECRET`: 64 hex chars (minimum 32 chars, high entropy, non-placeholder)
- `ENCRYPTION_KEY`: exactly 64 hex chars (32 bytes / 256 bits)
- `AUTH_USERNAME` / `AUTH_PASSWORD`: demo reviewer credentials (password >= 12 chars) for frontend sessions
- `AUTH_SERVICE_USERNAME` / `AUTH_SERVICE_PASSWORD` *(optional)*: distinct service credentials (password >= 16 chars) granting `documents:extract:encrypted`
- `GEMINI_API_KEY`: Google AI Studio key (backend-only; **never** place secrets in `frontend/.env` or `VITE_*`)

The backend runs `validateSecurityConfig()` on startup in `backend/server.js` and refuses to boot (without printing secret values) if required keys or credentials are missing, weak, or using placeholders.

### 3. Run Locally

```bash
# Backend API (http://localhost:5000)
npm start

# Frontend React + Vite UI (http://localhost:5173)
npm --prefix frontend run dev
```

### 4. Run Tests & Production Build

```bash
# Security + backend + frontend automated test suite (88 tests)
node --test tests/security.test.js tests/server.test.js tests/frontendValidation.test.js tests/frontendUploadApi.test.js tests/frontendExtractionApi.test.js tests/frontendReviewFields.test.js tests/frontendExport.test.js tests/imagePreprocessor.test.js tests/gemini.service.test.js tests/extraction.test.js

# Frontend production bundle
npm --prefix frontend run build
```

---

## API Endpoints

| Method & Path | Auth / Scope | Purpose |
| --- | --- | --- |
| `GET /api/v1/health` | Public | Liveness check (no PII) |
| `POST /api/v1/auth/token` | Public (IP brute-force rate-limited) | Exchanges credentials for a short-lived HS256 JWT |
| `POST /api/v1/upload` | Bearer JWT (`documents:upload`) | Validates & preprocesses uploaded contract (`document` field) and deletes temp file |
| `POST /api/v1/vision/analyze` | Bearer JWT (`documents:extract`) | Diagnostic Gemini Vision document summary endpoint |
| `POST /api/v1/extract` | Bearer JWT (`documents:extract`, plus `documents:extract:encrypted` if `X-Encrypted-Response: true`) | Extracts structured bilingual tenancy contract JSON matching the exact assessment schema |

### Mandatory Assessment Response Schema (`POST /api/v1/extract`)

```json
{
  "document_type": "tenancy_contract",
  "processing_time_ms": 0,
  "extracted_fields": {
    "contract_number": { "value": "string | null", "confidence": 0.0 },
    "landlord_name_en": { "value": "string | null", "confidence": 0.0 },
    "landlord_name_ar": { "value": "string | null", "confidence": 0.0 },
    "tenant_name_en": { "value": "string | null", "confidence": 0.0 },
    "tenant_name_ar": { "value": "string | null", "confidence": 0.0 },
    "property_address_en": { "value": "string | null", "confidence": 0.0 },
    "property_address_ar": { "value": "string | null", "confidence": 0.0 },
    "annual_rent_aed": { "value": "number | null", "confidence": 0.0 },
    "start_date": { "value": "YYYY-MM-DD | null", "confidence": 0.0 },
    "end_date": { "value": "YYYY-MM-DD | null", "confidence": 0.0 },
    "raw_arabic_text": "string",
    "raw_english_text": "string"
  },
  "warnings": ["string"]
}
```

- Unrelated readable documents return `"document_type": "unknown"`, `null` values with `0.0` confidence for all 10 structured fields, preserved raw text, and an explanatory warning.
- Confidence scores are AI-estimated review indicators, not statistically calibrated probabilities.

---

## Security Architecture

### 1. Authentication Design, JWT Lifecycle & Limitations
- **JWT Verification (`backend/services/jwt.service.js`, `backend/middleware/auth.middleware.js`):** Uses `jsonwebtoken` with algorithm pinning (`algorithms: ["HS256"]` only, blocking `"alg": "none"` and RS256→HS256 confusion), enforcing signature, `exp`, `nbf`, `iss`, and `aud`. Missing, malformed, invalid, or expired tokens return `401 Unauthorized`; valid tokens lacking a required scope return `403 Forbidden`.
- **Credential Verification (`backend/services/authCredentials.service.js`):** Configured passwords are derived **once at startup** using Node's memory-hard `crypto.scryptSync` (`N=16384, r=8, p=1`) with a random 16-byte per-boot salt and verified with `crypto.timingSafeEqual`. Different-length usernames are normalized into equal-length 32-byte buffers strictly for constant-time equality (SHA-256 is **not** used as a password hash), and unknown-username attempts execute a dummy `scryptSync` to normalize timing.
- **Role / Scope Isolation:** Normal reviewer sessions (`AUTH_USERNAME`) receive `documents:upload` and `documents:extract` only. Authorized service credentials (`AUTH_SERVICE_USERNAME`) receive `documents:extract:encrypted`.
- **Frontend Session Hygiene:** The React UI holds the short-lived JWT (`15m`) strictly in component memory—never in `localStorage` or `VITE_*` environment variables.
- **Limitations:** Static `.env` credentials are intended strictly for this single-tenant, database-free assessment (no user registration, per-user RBAC database, MFA, or server-side pre-expiry JWT revocation blocklist).

### 2. AES-256-GCM Encryption Design & Key Management
- **Service (`backend/services/encryption.service.js`):** Uses Node.js built-in `node:crypto` `aes-256-gcm` with a startup-validated 256-bit `ENCRYPTION_KEY`.
- **Envelope Format:**
  ```json
  {
    "encrypted": true,
    "algorithm": "aes-256-gcm",
    "version": 1,
    "iv": "<base64 12-byte random IV>",
    "authTag": "<base64 16-byte GCM tag>",
    "ciphertext": "<base64 encrypted UTF-8 JSON>",
    "aad": "tenancy_contract:v1"
  }
  ```
  - **IV (12 bytes):** Fresh cryptographically random `crypto.randomBytes(12)` per encryption call (NIST SP 800-38D recommendation), guaranteeing semantic security so identical plaintexts produce distinct ciphertexts.
  - **Ciphertext:** Confidentiality-protected UTF-8 JSON bytes.
  - **Auth Tag (16 bytes) & AAD (`tenancy_contract:v1`):** Verified by `decipher.final()`; any 1-bit modification to ciphertext, IV, tag, AAD, or wrong key causes decryption to fail immediately.
- **Authorized Use Case & Honest Boundaries:**
  - Activated on `POST /api/v1/extract` **only** when both `X-Encrypted-Response: true` and the `documents:extract:encrypted` service scope are present. Normal frontend sessions always receive the standard assessment JSON schema (and receive `403 Forbidden` if attempting `X-Encrypted-Response: true`).
  - `ENCRYPTION_KEY` is never exposed to the browser, and **no public decryption API endpoint** is exposed (preventing decryption-oracle attacks).
  - **Honest Limitations:** Because this pipeline is stateless and deletes temporary files before calling Gemini (no database or disk persistence of extracted results), **persistent encryption at rest is not claimed**. Symmetric AES-256-GCM protects sensitive PII payloads in service-to-service API envelopes for trusted backend consumers sharing `ENCRYPTION_KEY` via a secret manager; browser-to-server transport confidentiality relies on HTTPS/TLS. Automated KMS key rotation is not yet implemented (`version: 1` supports future key-ID versioning).

### 3. File Upload & PDF Security
- Enforces 5 MB maximum upload size (`413`), single-file limit (`files: 1`, `400`), strict MIME-to-extension allowlist (`.pdf`, `.jpg`, `.jpeg`, `.png`, `415`), sanitized original filenames + `crypto.randomUUID()` disk filenames, and 8-byte magic-byte signature verification (`400`).
- **Single-Page PDF Validation (`backend/utils/pdfValidation.js`):** Uses `pdf-lib` (`PDFDocument.load(..., { ignoreEncryption: false })`) to parse real PDF structures and reject multi-page PDFs (`pageCount > 1`), malformed/truncated PDFs, and password-encrypted PDFs with `400`.
- **Image Decompression-Bomb Protection:** Sharp decodes bounded buffers with `IMAGE_MAX_PIXELS` (`25,000,000` pixels) and `failOn: "error"`.
- **Path-Confined Cleanup (`backend/utils/fileCleanup.js`):** Verifies target path containment within `UPLOAD_DIR` and deletes temporary files **before** external Gemini API calls and across all validation/error paths.

### 4. Rate Limiting & Concurrency Protection
- Env-configurable in-memory rate limiters (`backend/middleware/rateLimiter.js`) protect `POST /api/v1/auth/token` (IP-keyed brute-force protection), `/api/v1/upload`, `/api/v1/vision/analyze`, and `/api/v1/extract` (JWT subject / IP keyed), returning `429` with `RateLimit-*` and `Retry-After` headers.
- Concurrency limiter (`backend/middleware/concurrencyLimiter.js`) caps simultaneous AI/image extractions (`MAX_CONCURRENT_EXTRACTIONS`, default `3`), releasing slots on both `finish` and `close` and returning `503` when saturated.
- **Limitation:** The in-memory store is single-instance only—it is not shared across horizontally scaled replicas and resets on process restart.

### 5. CORS, Helmet & Reverse Proxy (`TRUST_PROXY`)
- Strict `ALLOWED_ORIGINS` allowlist rejects unknown browser origins with `403`.
- Helmet enforces strict API CSP (`default-src 'none'; frame-ancestors 'none'`), `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, removes `X-Powered-By`, and enables HSTS **only** when `NODE_ENV=production`.
- Protected and auth endpoints emit `Cache-Control: no-store` and `Pragma: no-cache`.
- `TRUST_PROXY` defaults to `0` (`false`) so client-forged `X-Forwarded-For` headers cannot spoof `req.ip` locally; `TRUST_PROXY=true` is explicitly rejected at startup.

### 6. PII & Logging Protection
- Request bodies, Authorization headers, base64 images/PDFs, extracted tenant/landlord PII, and secrets are never logged.
- `backend/utils/logSanitizer.js` strips CRLF/control characters (preventing log injection), redacts Bearer tokens, JWTs, data URIs, 64+ char hex keys, long base64 strings, and literal configured secret values before writing error log lines.
- `backend/middleware/errorHandler.js` masks internal 5xx details and never exposes stack traces in `NODE_ENV=production`.

### 7. HTTPS & Production Deployment Readiness
- Local development runs over plain HTTP (`http://localhost:5000` / `http://localhost:5173`) and is **not** encrypted at the transport layer.
- In production, deploy behind a TLS 1.2+/1.3-terminating reverse proxy or managed hosting platform (e.g., Nginx, Cloudflare, AWS ALB, Render, Railway):
  1. Enforce HTTP → HTTPS redirection at the edge/proxy.
  2. Set `NODE_ENV=production` (activates `Strict-Transport-Security` HSTS headers and 5xx error masking).
  3. Set `TRUST_PROXY=1` **only** when behind a single trusted reverse proxy that strips/overwrites client `X-Forwarded-For` headers.
  4. Restrict `ALLOWED_ORIGINS` to your exact HTTPS frontend origin(s).
  5. If cookie-based sessions are introduced in the future, mark all auth cookies `HttpOnly; Secure; SameSite=Strict`.

---

## AI Model Selection & Trade-offs

- **Selected Model:** Google Gemini Vision (`gemini-3.5-flash-lite`) via `@google/genai` with `temperature: 0` and native JSON Schema structured output (`responseMimeType: "application/json"`, `responseJsonSchema`).
- **Why VLM over Hybrid OCR + LLM:** Native Vision-Language Models read mixed right-to-left Arabic and left-to-right English tables, bilingual headers, stamps, and mildly skewed scans directly in a single pass without cascading OCR layout-segmentation errors, achieving low latency and predictable per-page cost while keeping backend dependencies lightweight (no local GPU or Tesseract/PaddleOCR binary maintenance).

---

## Security Limitations & Future Improvements

1. **Identity Provider & User Management:** Replace static `.env` credentials with OAuth 2.0 / OIDC or database-backed user accounts using per-user salted Argon2id/scrypt hashes, MFA, and short-lived access + rotating refresh tokens with server-side revocation.
2. **Distributed Rate Limiting:** Back rate limiting and concurrency throttling with Redis or an API gateway/WAF for multi-instance horizontal scaling.
3. **KMS Key Management & Rotation:** Manage `ENCRYPTION_KEY` and `JWT_SECRET` in cloud KMS / Secret Manager (AWS KMS, GCP KMS, Azure Key Vault) with envelope `keyId` versioning for zero-downtime key rotation.
4. **Encrypted Persistence (If Needed Later):** If temporary document retrieval (`GET /api/v1/documents/:id`) is added in the future, store only AES-256-GCM-encrypted payloads with strict per-user ownership checks and short TTL auto-expiration.
