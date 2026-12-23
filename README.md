# Bilingual Vision Extraction

End-to-end AI document intelligence pipeline for extracting, reviewing, editing, and exporting structured data from bilingual **Arabic (RTL) and English (LTR)** UAE tenancy contracts—built with scoped JWT authentication, AES-256-GCM payload encryption, and strict schema validation.

> **Privacy Notice:** Use only synthetic, publicly available, or redacted sample documents for testing and demos. Never upload real government IDs or personal tenancy contracts to third-party APIs or commit them to Git.

---

## 1. Overview & Key Features

**Problem:** UAE tenancy contracts combine right-to-left Arabic and left-to-right English tables, often uploaded as photos, scans, or PDFs with skew, low contrast, or missing fields. Manual entry is slow and error-prone, while naive OCR scrambles bidirectional layouts and lacks PII security controls.

**Solution:** A clean, stateless three-layer pipeline (**React + Vite** frontend → **Node.js + Express 5** secured API → **Gemini Vision + Zod** extraction) that extracts 10 structured fields + raw bilingual text into the exact assessment JSON schema without persisting sensitive files to disk.

### Key Features
- **Upload & Live Preview:** Drag-and-drop or file picker for **PNG, JPG/JPEG, and single-page PDF** (max 5 MB) with instant local preview (`URL.createObjectURL` + `URL.revokeObjectURL` cleanup).
- **Bilingual Arabic–English Extraction:** Handles bilingual, Arabic-only, English-only, missing-field, low-contrast, skewed, and unrelated documents without cross-language translation or hallucination.
- **Side-by-Side RTL/LTR Review & Editing:** Sticky desktop preview alongside 10 editable fields (`dir="rtl"` / `lang="ar"` for Arabic, `dir="ltr"` for English), immutable original AI output, `Manually Edited` indicators, per-field Reset & Reset All, and transparent latency/confidence display.
- **Validated JSON & CSV Export:** Client-side downloads for **schema-exact JSON** and **UTF-8 BOM CSV** (Excel Arabic compatible, RFC 4180 multiline-safe, text-only formula-injection protected).
- **End-to-End Security:** HS256-pinned JWT auth (`401`/`403` scopes), startup `scrypt` password hashing, service-scoped AES-256-GCM encrypted envelopes, `pdf-lib` single-page PDF checks, Sharp `25 MP` pixel-bomb protection, rate/concurrency limiting, strict CORS/Helmet, and temp-file deletion **before** AI calls.

---

## 2. Technology Stack (Quick Reference)

| Layer | Technology | Purpose |
| --- | --- | --- |
| **Frontend** | React 19, Vite 6, ES Modules, Plain CSS | Component UI, in-memory JWT session, live preview, RTL/LTR editing, WCAG AA contrast, client-side JSON/CSV export |
| **Backend** | Node.js (v24), Express 5, Dotenv | Versioned `/api/v1` REST API, middleware pipeline, env-based config & startup validation |
| **Upload & Vision Prep** | Multer 2, `pdf-lib`, Sharp (`libvips`) | 5 MB / 1-file UUID staging, single-page/non-encrypted PDF checks, EXIF rotation, `<= 2048px` resize, conservative lighting enhancement, `25 MP` pixel-bomb limit |
| **Vision AI & Schema** | `@google/genai` (`gemini-3.5-flash-lite`), Zod 4 | Multimodal Arabic–English extraction (`temperature: 0`, JSON schema, 30 s timeout) + strict runtime & UTC calendar-date validation |
| **Security & Crypto** | `jsonwebtoken`, Node `crypto`, Helmet, CORS | HS256 JWT (`401`/`403`), startup `scrypt` + `timingSafeEqual`, AES-256-GCM encryption, security headers, strict origin allowlist |
| **Testing** | Node `node:test`, `node:assert`, `scripts/` | 95 automated tests (E2E, security, reliability, unit, SSR UI) + reproducible live Gemini evaluation scripts |

---

## 3. Architecture & End-to-End Flow

### End-to-End Document Lifecycle (At a Glance)
1. **Sign In:** User authenticates at `POST /api/v1/auth/token` → backend verifies startup `scrypt` hash → returns 15m HS256 JWT held in **React memory only**.
2. **Select & Preview:** Frontend validates type/size and renders a local preview before upload.
3. **Protect & Validate:** `POST /api/v1/extract` runs Helmet, CORS, `no-store`, HS256 JWT (`401`/`403`), rate limit (`429`), concurrency cap (`503`), Multer 5 MB/UUID staging, 8-byte magic bytes, and `pdf-lib` single-page PDF check.
4. **Preprocess & Clean Up:** Sharp preprocesses images in a `Buffer` (PDFs pass through) → **temp file is deleted BEFORE calling Gemini**.
5. **Extract & Validate:** Gemini Vision returns JSON → `parseStrictJson` + normalization + Zod `.strict()` calendar validation → returns exact assessment JSON (or AES-256-GCM envelope for authorized `documents:extract:encrypted` service clients).
6. **Review & Export:** React renders side-by-side RTL/LTR editing without mutating original AI results, then exports validated JSON or UTF-8 BOM CSV locally.

### Diagram 1: High-Level System Architecture

```mermaid
flowchart LR
    User["Reviewer Browser (React + Vite)"]
    Svc["Authorized Backend Service (Optional)"]

    subgraph API["Node.js + Express 5 Backend (/api/v1)"]
        Edge["Helmet + CORS + TRUST_PROXY"]
        Auth["HS256 JWT + Scopes"]
        Limit["Rate + Concurrency Limiters"]
        Val["Multer + Magic Bytes + pdf-lib"]
        Prep["Sharp Buffer Prep / PDF Passthrough"]
        Clean["Delete Temp File (Before AI)"]
        Ext["Extraction + Zod .strict()"]
        Enc["AES-256-GCM Service"]
    end

    Gem["Gemini Vision API (gemini-3.5-flash-lite)"]

    User -->|"HTTPS/TLS + Bearer JWT"| Edge
    Svc -->|"HTTPS/TLS + Service JWT + X-Encrypted-Response: true"| Edge
    Edge --> Auth --> Limit --> Val --> Prep --> Clean --> Ext
    Ext <-->|"Base64 inlineData + JSON Schema"| Gem
    Ext -->|"Default: Assessment JSON"| User
    Ext -->|"documents:extract:encrypted"| Enc -->|"AES-256-GCM Envelope"| Svc
```

### Diagram 2: Document Upload & Extraction Sequence

```mermaid
sequenceDiagram
    participant UI as React Frontend
    participant API as Express /api/v1/extract
    participant VAL as Multer + Magic Bytes + pdf-lib
    participant IMG as Sharp / Buffer
    participant FS as Temp Disk
    participant AI as Gemini Vision
    participant ZOD as Zod Validator

    UI->>API: POST /api/v1/extract (FormData document + Bearer JWT)
    API->>API: JWT (401/403), Rate Limit (429), Concurrency (503)
    API->>VAL: 5 MB cap, 1 file, MIME+ext, UUID name, magic bytes, 1-page PDF
    VAL->>FS: Write temp UUID file
    API->>IMG: Read Buffer (+ Sharp EXIF/resize/lighting for images)
    API->>FS: Delete temp file BEFORE external AI call
    API->>AI: generateContent (inlineData, temperature=0, 30s timeout)
    AI-->>API: Structured JSON text
    API->>ZOD: Strict JSON parse + normalize + UTC calendar check
    ZOD-->>API: Validated assessment JSON + processing_time_ms
    API-->>UI: 200 OK (Cache-Control: no-store)
```

<details>
<summary><strong>More Architecture Diagrams (Auth Flow, AI Pipeline, Review & Export Flow)</strong></summary>

#### Diagram 3: Authentication & Authorization Flow

```mermaid
sequenceDiagram
    participant C as Client (UI or Service)
    participant AUTH as POST /api/v1/auth/token
    participant CRED as Startup scrypt Verifier
    participant JWT as HS256 JWT Service
    participant EP as Protected Endpoint

    C->>AUTH: POST username + password (IP rate-limited)
    AUTH->>CRED: Constant-time username + salted scrypt password verify
    alt Invalid
        AUTH-->>C: 401 Invalid username or password
    else Demo Reviewer
        AUTH->>JWT: Sign HS256 JWT (15m, upload + extract)
        AUTH-->>C: 200 OK (stored in React memory only)
    else Authorized Service Client
        AUTH->>JWT: Sign HS256 JWT (15m, upload + extract + extract:encrypted)
        AUTH-->>C: 200 OK
    end
    C->>EP: Authorization: Bearer token
    Note over EP: Missing/invalid/expired -> 401 | Missing scope -> 403
```

#### Diagram 4: AI Extraction & Validation Pipeline

```mermaid
flowchart TD
    In["Validated PNG / JPG / 1-Page PDF"] --> Type{"MIME Type"}
    Type -->|"Image"| Sharp["Sharp (25 MP limit, EXIF rotate, <= 2048px, adaptive lighting)"]
    Type -->|"PDF"| Pass["PDF Passthrough (No rasterization)"]
    Sharp --> Del["Delete Temp File Immediately"]
    Pass --> Del
    Del --> Gem["Gemini Vision (temperature=0, responseJsonSchema, 30s AbortController)"]
    Gem --> Parse["parseStrictJson (Rejects empty / Markdown / malformed JSON)"]
    Parse --> Norm["Normalize (null => confidence 0.0, unknown => all-null, date-order warning)"]
    Norm --> Zod["Zod .strict() + UTC Calendar Date Check"]
    Zod -->|"Pass"| Out["Exact Assessment JSON"]
    Zod -->|"Fail"| Err["502 EXTRACTION_SCHEMA_INVALID"]
```

#### Diagram 5: Manual Review & Export Workflow

```mermaid
flowchart TD
    Res["Immutable extractionResult"] --> Ed["Separate editedFields State"]
    Ed --> UI["Side-by-Side RTL/LTR Editor (Reset Field / Reset All)"]
    UI --> Gate["Validate Rent (>= 0) & Dates (YYYY-MM-DD)"]
    Gate -->|"Invalid"| Blk["Block Export with Field Error"]
    Gate -->|"JSON"| J["Schema-Exact JSON (Real null, Unchanged Confidence, No UI Keys)"]
    Gate -->|"CSV"| C["UTF-8 BOM CSV (RFC 4180 Quoting + Text-Only Formula Guard)"]
    J --> DL["Blob + URL.createObjectURL + Deferred Revoke (1000ms)"]
    C --> DL
```

</details>

---

## 4. Installation & Setup

### Prerequisites
- **Node.js** `v20+` (verified on `v24.15.0`) and **npm**
- **Google AI Studio Gemini API Key** (backend-only)

### Quick Start Commands

```bash
# 1. Install backend and frontend dependencies
npm install
npm --prefix frontend install

# 2. Copy environment templates
cp .env.example .env
cp frontend/.env.example frontend/.env

# 3. Generate strong 256-bit JWT_SECRET and ENCRYPTION_KEY (paste into root .env)
node -e "console.log('JWT_SECRET=' + require('crypto').randomBytes(32).toString('hex')); console.log('ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'));"
```

Configure these in root **`.env`** (gitignored; never commit real secrets and never place backend secrets in `frontend/.env` or `VITE_*`):
- `JWT_SECRET` (64 hex chars), `ENCRYPTION_KEY` (64 hex chars / 32 bytes), `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash-lite`
- `AUTH_USERNAME` & `AUTH_PASSWORD` (min 12 chars, non-placeholder — used to sign in on the UI)
- `AUTH_SERVICE_USERNAME` & `AUTH_SERVICE_PASSWORD` *(optional, min 16 chars, distinct username — grants `documents:extract:encrypted`)*

> Startup fail-fast: `backend/server.js` validates all security config on boot without printing secret values.

```bash
# 4. Run Backend (http://localhost:5000) and Frontend (http://localhost:5173)
npm start
npm --prefix frontend run dev

# 5. Run Full Test Suite (95 tests) & Frontend Production Build
node --test tests/e2e.test.js tests/reliability.test.js tests/security.test.js tests/server.test.js tests/frontendValidation.test.js tests/frontendUploadApi.test.js tests/frontendExtractionApi.test.js tests/frontendReviewFields.test.js tests/frontendExport.test.js tests/imagePreprocessor.test.js tests/gemini.service.test.js tests/extraction.test.js
npm --prefix frontend run build
```

---

## 5. API Endpoints & Response Schema

| Method & Endpoint | Auth / Scope | Request | Key Responses |
| --- | --- | --- | --- |
| `GET /api/v1/health` | Public | — | `200` status + timestamp (no PII) |
| `POST /api/v1/auth/token` | Public (IP rate-limited) | JSON `{ username, password }` | `200` HS256 JWT + scopes (`no-store`) · `400`, `401`, `429` |
| `POST /api/v1/upload` | Bearer (`documents:upload`) | `multipart/form-data` (`document`) | `200` validation & Sharp metadata · `400`, `401`, `403`, `413`, `415`, `429` |
| `POST /api/v1/vision/analyze` | Bearer (`documents:extract`) | `multipart/form-data` (`document`) | `200` diagnostic Gemini summary · `400`–`504` |
| `POST /api/v1/extract` | Bearer (`documents:extract` + optional `documents:extract:encrypted`) | `multipart/form-data` (`document`); optional `X-Encrypted-Response: true` | `200` **exact assessment JSON schema** (or AES-256-GCM envelope for authorized service clients) · `400`, `401`, `403`, `413`, `415`, `429`, `502`, `503`, `504` |

### Exact Mandatory Assessment JSON Schema (`POST /api/v1/extract`)

```json
{
  "document_type": "tenancy_contract",
  "processing_time_ms": 4521,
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

- **Unrelated documents:** `"document_type": "unknown"`, all 10 fields `{ "value": null, "confidence": 0.0 }`, preserved raw text, plus warning.
- **Encrypted envelope (authorized service clients only):** `{ encrypted: true, algorithm: "aes-256-gcm", version: 1, iv, authTag, ciphertext, aad: "tenancy_contract:v1" }`.

---

## 6. Security Controls & Honest Limitations (Quick Reference)

| Control | Implementation | Honest Limitation / Production Upgrade |
| --- | --- | --- |
| **JWT Auth & Scopes** | `jsonwebtoken` with `algorithms: ["HS256"]` pinned, `iss`/`aud`/`exp`/`nbf`, `401` vs. `403` scopes; frontend holds JWT in memory only | Static `.env` demo/service credentials & stateless JWTs (no DB RBAC, MFA, or pre-expiry revocation) → swap for OAuth 2.0 / OIDC or DB + Argon2id |
| **Password Verification** | Startup `crypto.scryptSync` (`N=16384, r=8, p=1`, 16B random salt) + `timingSafeEqual` (dummy `scrypt` on unknown user) | Single-operator assessment model; production needs per-user salted hashes in an identity store |
| **AES-256-GCM Encryption** | Built-in `node:crypto`, 32B `ENCRYPTION_KEY`, unique random 12B IV, 16B GCM authTag, AAD; gated by `documents:extract:encrypted`; no public `/decrypt` oracle | Pipeline is stateless (no DB/disk persistence, so **no encryption at rest claimed**); symmetric key is for trusted service-to-service hops, not browser decryption; add KMS key rotation |
| **Upload & PDF Security** | Multer 5 MB/1-file UUID staging + MIME/ext map + 8B magic bytes + `pdf-lib` single-page/non-encrypted PDF check + Sharp `25 MP` pixel-bomb cap | In-memory PDF parsing bounded by 5 MB cap |
| **Temp Cleanup & Logging** | Path-confined `cleanupFile()` deletes files **before** Gemini & on all errors; `logSanitizer.js` redacts JWTs/hex keys/base64/CRLF; prod hides 5xx internals | Defense-in-depth; never log request bodies or extracted PII |
| **Abuse, CORS & Proxy** | Env-configurable rate limiters (`429`) + concurrency cap (`503`), strict `ALLOWED_ORIGINS` (`403`), Helmet (`no-store`, prod HSTS), `TRUST_PROXY=0` anti-spoofing | In-memory limiters are single-instance & reset on restart → back with Redis / WAF in multi-instance prod |
| **HTTPS / TLS Readiness** | Local dev is plain HTTP; prod terminates TLS 1.2+/1.3 at reverse proxy with `NODE_ENV=production` (enables HSTS) and `TRUST_PROXY=1` | Documented deployment config; secure cookies (`HttpOnly; Secure; SameSite=Strict`) if cookies added later |

---

## 7. AI Model Rationale & Preprocessing Decisions

| Decision | Why We Chose It | Trade-offs / Mitigations |
| --- | --- | --- |
| **Gemini Vision (`gemini-3.5-flash-lite`) vs. Hybrid OCR + LLM** | Reads mixed RTL Arabic + LTR English tables, numerals, and stamps natively in a single ~2.5–4 s pass at low per-page cost without OCR layout-scrambling errors or Tesseract/GPU maintenance | External provider latency (~85–99% of request time) & intermittent `503` spikes → mitigated via manual Retry UI (zero auto-retry loops) and env-configurable `GEMINI_MODEL` |
| **Sharp Buffer Preprocessing** | Reads temp file into a `Buffer` (avoids Windows `libvips` `EBUSY` locks), EXIF auto-rotates, resizes `<= 2048px`, and conservatively boosts only dim/faded scans; PDFs pass through untouched | Severe skew or handwritten Arabic can still reduce OCR clarity → human-in-the-loop editing |
| **Zod `.strict()` + Confidence Honesty** | Enforces exact contract keys, real UTC calendar dates, and `null => confidence: 0.0`; verbalized confidence is shown untouched with an explicit UI disclaimer (not a calibrated probability) | Verbalized scores cluster tightly (`0.95–0.99`) → future calibration via `logprobs`, cross-OCR agreement, and Platt scaling |

---

## 8. Testing & Evaluation Evidence

Detailed evidence lives in **[`docs/TESTING_REPORT.md`](docs/TESTING_REPORT.md)** and **[`samples/EVALUATION_EVIDENCE.md`](samples/EVALUATION_EVIDENCE.md)**.

| Evaluation Category | Actual Verified Result |
| --- | --- |
| **Automated Test Suite (`node:test`)** | **95 / 95 passed** across 12 test files (`22 suites`, `0 failed`, `7.39 s`) |
| **Frontend Production Build** | **Passed** (`npm --prefix frontend run build`, `1.30 s`, `44 modules`) |
| **Committed Synthetic Samples (`samples/`)** | **30 / 30 exact field matches** across 3 contracts: `01_bilingual` (`10/10`, `4.52 s`), `02_arabic_dominant` (`10/10`, `2.70 s`, `3/3` EN `null`), `03_english_dominant` (`10/10`, `6.11 s` after 1 retry on initial `503`, `3/3` AR `null`, ignored deposit distractor) |
| **Broad Live Evaluation (Milestone 17)** | **9 / 10 completed** (`1` inconclusive due to repeated upstream `503`): **89 / 90 (98.9%) exact**, **90 / 90 (100%) normalized** (1 Arabic `،` vs. ASCII `,` on PDF), **18 / 18 (100%) missing-field `null` + `0.0`**, **9 / 9 (100%) doc classification** (incl. invoice → `unknown`) |
| **Measured Latency Breakdown** | `pdf-lib` `~7 ms` · Sharp `83–360 ms` warm · Gemini Vision + Zod `2.54–3.94 s` |

---

## 9. Future Production Improvements

1. **Confidence Calibration:** Combine token `logprobs`, secondary-OCR agreement, `raw_*_text` verification, and Platt/temperature scaling on labeled UAE contracts.
2. **Distributed Scaling & Reliability:** Move rate limiting to Redis/WAF and extraction to an async worker queue (BullMQ / Cloud Tasks) with bounded exponential backoff for upstream `503`s.
3. **Enterprise Auth & Key Management:** Replace static `.env` credentials with OAuth 2.0 / OIDC (or DB-backed Argon2id accounts + refresh rotation) and manage keys in cloud KMS with `keyId` rotation.
4. **Arabic OCR Fallback & Audit History:** Add geometric deskewing / secondary Arabic OCR for heavily degraded scans, plus optional TTL-bounded AES-256-GCM encrypted audit storage.
5. **Observability & UAE Data Residency:** Add PII-free OpenTelemetry monitoring and evaluate regional Vertex AI or self-hosted VLMs (e.g., Qwen2.5-VL) for UAE PDPL compliance.
