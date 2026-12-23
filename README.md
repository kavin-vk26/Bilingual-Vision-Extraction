# Bilingual Vision Extraction

An end-to-end AI document intelligence application for extracting, reviewing, editing, and exporting structured information from bilingual **Arabic and English** UAE tenancy contracts, built with strict input validation, scoped JWT authentication, and AES-256-GCM authenticated encryption.

> **Privacy Notice:** Use only synthetic, publicly available, or redacted sample documents for testing and demonstrations. Never upload real government IDs or personal tenancy contracts to third-party APIs or commit them to Git.

---

## A. Project Overview

### Problem Statement
Real-estate and property-management teams in the UAE routinely process tenancy contracts written in mixed **Arabic (RTL)** and **English (LTR)** layouts—often uploaded as scanned images, phone photos, or single-page PDFs with varying lighting, skew, or missing bilingual fields. Manual data entry is slow and error-prone, while naive OCR pipelines frequently scramble bidirectional Arabic–English tables and lack security controls for sensitive identity data (PII).

### Proposed Solution
**Bilingual Vision Extraction** provides a three-layer, stateless document intelligence pipeline:
1. A responsive **React + Vite** frontend with live document preview, RTL/LTR rendering, human-in-the-loop editing, and validated JSON/CSV export.
2. A hardened **Node.js + Express 5** backend enforcing scoped HS256 JWT authentication, multi-layer file/PDF validation (`Multer` + magic bytes + `pdf-lib`), `Sharp` image preprocessing, immediate temporary-file cleanup, rate/concurrency limiting, and `AES-256-GCM` authenticated payload encryption.
3. A **Google Gemini Vision (`gemini-3.5-flash-lite`) + Zod v4** extraction pipeline returning a strictly validated assessment JSON schema with per-field AI confidence indicators and warnings.

### Main Objectives & Intended Users
- **Intended Users:** Property-management operations reviewers, leasing coordinators, and backend real-estate systems ingesting bilingual UAE tenancy agreements.
- **Core Objectives:** High-accuracy bilingual extraction without cross-language hallucination, strict schema predictability, transparent human-in-the-loop review, and strong transport/API/PII security hygiene without unnecessary database or infrastructure complexity.

---

## B. Features

- **Drag-and-Drop & File-Picker Upload:** Supports **PNG, JPG/JPEG, and single-page PDF** documents up to **5 MB**, with client-side validation and live local preview (`URL.createObjectURL` with `URL.revokeObjectURL` cleanup).
- **Arabic–English Vision Extraction:** Powered by Google Gemini Vision (`@google/genai`), handling bilingual, Arabic-only, English-only, missing-field, low-contrast, skewed, and unrelated documents without inventing or translating missing values.
- **Image Preprocessing (Sharp):** EXIF auto-rotation, aspect-ratio-preserving downscaling (`<= 2048 px`), conservative luminance/contrast enhancement for dim/faded scans, decompression-bomb protection (`25 MP` limit), and zero-rasterization PDF passthrough.
- **Strict Structured JSON Schema (Zod v4):** Guarantees exact property names, real UTC calendar date validation (`YYYY-MM-DD`), numeric AED annual rent, `null` + `0.0` confidence for missing fields, and `document_type: "unknown"` for unrelated documents.
- **Transparent Confidence & Latency Display:** Shows backend end-to-end `processing_time_ms` and unmodified AI-estimated confidence indicators with an explicit notice that scores are not statistically calibrated probabilities.
- **Human-in-the-Loop Editing & Bilingual RTL/LTR UI:** Side-by-side desktop view (sticky preview), paired English/Arabic labels, `dir="rtl"` / `lang="ar"` + selective `unicode-bidi: isolate` for Arabic, `dir="ltr"` for English, immutable original AI results, `Manually Edited` indicators, per-field Reset and Reset All, and WCAG 2.1 AA contrast.
- **Validated JSON & CSV Export:** Client-side Blob downloads generating schema-exact formatted UTF-8 JSON (zero frontend-only keys) and spreadsheet-safe UTF-8 BOM CSV with RFC 4180 quoting and text-only formula-injection neutralization.
- **Layered Security Controls:** HS256-pinned JWT authentication (`401`/`403` scopes), startup `scrypt` password hashing, opt-in service-scoped AES-256-GCM encrypted envelopes, `pdf-lib` single-page/encrypted/malformed PDF validation, rate limiting, concurrency capping, strict CORS, Helmet, `Cache-Control: no-store`, and PII/secret log sanitization.

---

## C. Technology Stack

### Frontend
| Technology | Purpose |
| --- | --- |
| **React 19** | Component-based UI managing in-memory auth session, file preview, immutable AI results, separate editable state, and validation feedback |
| **Vite 6** | Fast local HMR dev server and optimized production bundler (`frontend/dist/`) |
| **JavaScript (ES Modules)** | Pure, independently unit-testable validation, review-state, export, and API client utilities |
| **CSS3 (Plain Responsive CSS)** | WCAG AA design tokens, CSS logical properties, selective `unicode-bidi: isolate`, and desktop/tablet/mobile layouts without CSS framework overhead |

### Backend
| Technology | Purpose |
| --- | --- |
| **Node.js (v24 CommonJS)** | Backend runtime with built-in `node:crypto` and `node:test` |
| **Express.js 5** | Versioned `/api/v1` REST API routing, middleware pipeline, and centralized error handling |
| **Multer 2** | Multipart file upload handling enforcing 5 MB cap, single-file cap, MIME/extension filter, and UUID temporary filenames |
| **Sharp (`libvips`)** | High-speed buffer-based image preprocessing (EXIF rotation, resizing, conservative lighting enhancement, `25 MP` pixel-bomb protection) |
| **pdf-lib** | Pure-JS structural PDF parser enforcing single-page PDFs and rejecting malformed or password-encrypted PDFs |
| **@google/genai (Gemini API)** | Multimodal Vision-Language Model integration (`gemini-3.5-flash-lite`) with `temperature: 0`, native JSON Schema, and `AbortController` timeouts |
| **Zod 4** | Strict runtime schema validation enforcing exact response keys, types, real calendar dates, and `null => confidence: 0.0` invariants |
| **jsonwebtoken** | RFC 7519 JWT signing and verification with explicit `algorithms: ["HS256"]`, `iss`, `aud`, `exp`, and `nbf` checks |
| **Node.js `crypto`** | Memory-hard `scryptSync` startup password hashing, `timingSafeEqual` constant-time checks, `randomUUID` filenames, and `AES-256-GCM` authenticated encryption |
| **Helmet & CORS** | Security HTTP headers (CSP, frameguard, referrer policy, production-only HSTS) and strict environment-driven origin allowlist |

### Testing & Verification
| Tool | Purpose |
| --- | --- |
| **Node.js `node:test` & `node:assert/strict`** | 95 automated unit, security, reliability, SSR UI, and end-to-end tests across 12 test files |
| **Evaluation Scripts (`scripts/`)** | Reproducible live Gemini accuracy/confidence evaluation (`evaluate-ai-accuracy.js`, `generate-samples.js`, `evaluate-samples.js`) |
| **Postman / `curl` / `fetch`** | Interactive API endpoint, JWT `401`/`403`, and encrypted envelope verification |

---

## D. Architecture & Diagrams

- **Frontend Architecture (`frontend/src/`):** `App.jsx` coordinates in-memory `authSession`, `selectedFile`, immutable `extractionResult`, and separate `editedFields`. Presentational components (`AuthPanel`, `DropZone`, `SelectedFileCard`, `DocumentPreview`, `ExtractionResults`, `ExportControls`, `AlertBanner`) delegate network calls to `services/` (`authApi`, `uploadApi`, `extractionApi`) and pure logic to `utils/` (`fileValidation`, `reviewFields`, `exportUtils`).
- **Backend Architecture (`backend/`):** `server.js` validates security config and derives `scrypt` hashes once at startup before binding `app.js`. Requests pass through Helmet, strict CORS, `noStore`, JWT `requireAuth`, rate/concurrency limiters, Multer + magic-byte + `pdf-lib` validation, controllers, services (`imagePreprocessor`, `gemini`, `extraction`, `encryption`, `jwt`, `authCredentials`), and `errorHandler` (with `logSanitizer`).

### 1. High-Level System Architecture

```mermaid
flowchart LR
    User["Reviewer Browser (React + Vite)"]
    ServiceClient["Authorized Backend Service (Optional)"]

    subgraph Backend["Node.js + Express 5 API (/api/v1)"]
        Edge["Helmet + Strict CORS + TRUST_PROXY"]
        AuthMW["JWT Auth (HS256 + Scopes)"]
        Limiters["Rate Limiter + Concurrency Guard"]
        UploadMW["Multer + Magic Bytes + pdf-lib"]
        SharpSvc["Sharp Preprocessing / PDF Passthrough"]
        Cleanup["Temp File Cleanup (Before AI Call)"]
        ExtractSvc["Extraction Service + Zod Strict Schema"]
        EncryptSvc["AES-256-GCM Encryption Service"]
    end

    Gemini["Google Gemini Vision API (gemini-3.5-flash-lite)"]

    User -->|"HTTPS/TLS + Bearer JWT"| Edge
    ServiceClient -->|"HTTPS/TLS + Bearer JWT + X-Encrypted-Response: true"| Edge
    Edge --> AuthMW --> Limiters --> UploadMW --> SharpSvc --> Cleanup --> ExtractSvc
    ExtractSvc <-->|"Base64 inlineData + JSON Schema"| Gemini
    ExtractSvc -->|"Default: Verbatim Assessment JSON"| User
    ExtractSvc -->|"Scoped Service Only"| EncryptSvc -->|"AES-256-GCM Envelope"| ServiceClient
```

### 2. Document Upload & Extraction Sequence

```mermaid
sequenceDiagram
    participant U as React Frontend
    participant API as Express /api/v1/extract
    participant VAL as Multer + Magic Bytes + pdf-lib
    participant IMG as Sharp / Buffer Reader
    participant FS as Local Temp Storage
    participant AI as Gemini Vision API
    participant ZOD as Zod Strict Validator

    U->>API: POST /api/v1/extract (FormData document + Bearer JWT)
    API->>API: Verify HS256 JWT (401/403), Rate Limit (429), Concurrency (503)
    API->>VAL: Validate 5 MB, 1 file, MIME+ext, UUID name, magic bytes, single-page PDF
    VAL->>FS: Stage temporary UUID file
    VAL-->>API: Validation passed
    API->>IMG: Read bounded Buffer (+ Sharp EXIF/resize/lighting for images)
    API->>FS: Delete temporary file BEFORE calling Gemini
    FS-->>API: File deleted
    API->>AI: generateContent (inlineData Buffer, temperature=0, JSON schema, 30s timeout)
    AI-->>API: JSON text response
    API->>ZOD: Strict JSON parse + normalize + Zod calendar/schema validation
    ZOD-->>API: Validated assessment JSON + processing_time_ms
    API-->>U: 200 OK (Cache-Control: no-store, verbatim JSON schema)
```

### 3. Authentication & Authorization Flow

```mermaid
sequenceDiagram
    participant C as Client (React UI or Service)
    participant AUTH as POST /api/v1/auth/token
    participant CRED as authCredentials.service (scrypt)
    participant JWT as jwt.service (HS256)
    participant EP as Protected Endpoint (/extract)

    C->>AUTH: POST username + password
    AUTH->>AUTH: IP brute-force rate limit check (429 if exceeded)
    AUTH->>CRED: Constant-time username check + startup salted scrypt verify
    alt Invalid credentials
        CRED-->>AUTH: null
        AUTH-->>C: 401 Invalid username or password
    else Valid Reviewer Credentials
        CRED-->>AUTH: role=reviewer, scopes=[upload, extract]
        AUTH->>JWT: Sign HS256 JWT (15m, iss, aud)
        AUTH-->>C: 200 OK (token held in React memory only)
    else Valid Service Credentials
        CRED-->>AUTH: role=service, scopes=[upload, extract, extract:encrypted]
        AUTH->>JWT: Sign HS256 JWT (15m, iss, aud)
        AUTH-->>C: 200 OK (service Bearer token)
    end

    C->>EP: POST /api/v1/extract + Authorization: Bearer token
    EP->>JWT: Verify HS256 signature, exp, nbf, iss, aud
    Note over EP: Missing/invalid/expired -> 401<br/>Missing required scope or unauthorized X-Encrypted-Response -> 403
```

### 4. AI Extraction & Validation Pipeline

```mermaid
flowchart TD
    In["Validated File (PNG / JPG / Single-Page PDF)"] --> Branch{"MIME Type"}
    Branch -->|"image/png or image/jpeg"| Sharp["Sharp Buffer Pipeline (25 MP limit, EXIF rotate, <= 2048px, conservative stats lighting)"]
    Branch -->|"application/pdf"| PdfPass["PDF Passthrough (No rasterization)"]
    Sharp --> Del["Delete Temp File Immediately"]
    PdfPass --> Del
    Del --> Gem["Gemini Vision (gemini-3.5-flash-lite, temperature=0, responseJsonSchema, AbortController 30s)"]
    Gem --> Parse["parseStrictJson (Rejects empty, Markdown fences, malformed JSON)"]
    Parse --> Norm["normalizeCandidatePayload (Trim, null => confidence 0.0, unknown => all-null, date-order warning)"]
    Norm --> Zod["Zod .strict() Schema + UTC Calendar Date Check"]
    Zod -->|"Valid"| Out["Exact Assessment JSON + processing_time_ms"]
    Zod -->|"Invalid"| Err["502 EXTRACTION_SCHEMA_INVALID"]
```

### 5. Manual Review & Export Workflow

```mermaid
flowchart TD
    Resp["Backend extractionResult (Immutable State)"] --> Init["createEditableFieldsFromResult -> editedFields"]
    Init --> View["Side-by-Side UI (Sticky Preview + RTL Arabic / LTR English Inputs)"]
    View --> Edit["User Edits Field (Manually Edited Badge + Original AI Value Preserved)"]
    Edit --> Reset{"Reset Action?"}
    Reset -->|"Reset Field"| R1["resetSingleField (Restores 1 field)"] --> View
    Reset -->|"Reset All"| R2["resetAllFields (Restores all 10 fields)"] --> View
    Reset -->|"Export"| Val["validateEditedFieldsForExport (Non-negative rent + valid YYYY-MM-DD)"]
    Val -->|"Invalid"| Block["Block Export with Field-Specific Error"]
    Val -->|"Valid JSON"| JsonOut["serializeExportJson (Exact Assessment Schema, Real null, Unchanged Confidence)"]
    Val -->|"Valid CSV"| CsvOut["buildExportCsv (UTF-8 BOM, RFC 4180 Quoting, Text-Only Formula Neutralization)"]
    JsonOut --> Dl["Blob + URL.createObjectURL + Deferred URL.revokeObjectURL (1000ms)"]
    CsvOut --> Dl
```

---

## E. Installation & Setup

### Prerequisites
- **Node.js** `v20+` (verified on `v24.15.0`) and **npm** (`11.12.1`)
- A **Google AI Studio Gemini API Key** (backend-only)

### 1. Clone & Install Dependencies

```bash
git clone <your-repository-url>
cd "Bilingual Vision Extraction"

# Install backend dependencies
npm install

# Install frontend dependencies
npm --prefix frontend install
```

### 2. Configure Environment Variables

> **Strict Separation:** Backend secrets live **only** in the root `.env` (gitignored). Frontend `frontend/.env` may **only** contain public `VITE_*` variables (`VITE_API_BASE_URL`). Never put `GEMINI_API_KEY`, `JWT_SECRET`, `ENCRYPTION_KEY`, or `AUTH_PASSWORD` in `frontend/.env`.

Copy the root template and (optionally) the frontend template:

```bash
cp .env.example .env
cp frontend/.env.example frontend/.env
```

Generate cryptographically random 256-bit keys for `JWT_SECRET` and `ENCRYPTION_KEY`:

```bash
node -e "console.log('JWT_SECRET=' + require('crypto').randomBytes(32).toString('hex')); console.log('ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'));"
```

Set these required values in your local root `.env` (no real secrets in `.env.example`):
- `JWT_SECRET`: 64 hex chars generated above (minimum 32 chars, high entropy, non-placeholder)
- `ENCRYPTION_KEY`: exact 64 hex chars (32 bytes / 256 bits) generated above
- `AUTH_USERNAME`: demo reviewer username (e.g., `demo_reviewer`)
- `AUTH_PASSWORD`: strong password (>= 12 chars, not a placeholder or weak prefix)
- `AUTH_SERVICE_USERNAME` / `AUTH_SERVICE_PASSWORD` *(optional)*: distinct service credentials (>= 16 chars) granting `documents:extract:encrypted`
- `GEMINI_API_KEY`: your Google AI Studio API key
- `GEMINI_MODEL`: `gemini-3.5-flash-lite` (default)

On startup, `backend/server.js` runs `validateSecurityConfig()` and fails fast (without printing secret values) if any required secret or credential is missing or weak.

### 3. Run Backend & Frontend Locally

```bash
# Terminal 1 — Start Backend API (http://localhost:5000)
npm start

# Terminal 2 — Start Frontend Dev Server (http://localhost:5173)
npm --prefix frontend run dev
```

### 4. Run Automated Tests & Production Build

```bash
# Run full automated test suite (95 tests across 12 suites)
node --test tests/e2e.test.js tests/reliability.test.js tests/security.test.js tests/server.test.js tests/frontendValidation.test.js tests/frontendUploadApi.test.js tests/frontendExtractionApi.test.js tests/frontendReviewFields.test.js tests/frontendExport.test.js tests/imagePreprocessor.test.js tests/gemini.service.test.js tests/extraction.test.js

# Build frontend production bundle (outputs to frontend/dist/)
npm --prefix frontend run build
```

---

## F. API Documentation

All implemented endpoints are versioned under `/api/v1`.

### 1. `GET /api/v1/health`
- **Auth:** Public (no PII)
- **Headers:** None required
- **Success (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "Bilingual Vision Extraction API is running",
    "timestamp": "2026-12-23T06:00:00.000Z"
  }
  ```

### 2. `POST /api/v1/auth/token`
- **Auth:** Public (IP brute-force rate-limited via `RATE_LIMIT_AUTH_MAX`)
- **Required Headers:** `Content-Type: application/json`
- **Request Body:**
  ```json
  {
    "username": "demo_reviewer",
    "password": "YourConfiguredPassword"
  }
  ```
- **Success (`200 OK`, `Cache-Control: no-store`):**
  ```json
  {
    "success": true,
    "token": "<hs256-jwt>",
    "tokenType": "Bearer",
    "expiresIn": "15m",
    "expiresAt": "2026-12-23T06:15:00.000Z",
    "role": "reviewer",
    "scopes": ["documents:upload", "documents:extract"]
  }
  ```
- **Error Responses:** `400` (missing username/password), `401` (invalid credentials), `429` (too many authentication attempts).

### 3. `POST /api/v1/upload`
- **Auth:** Required — `Authorization: Bearer <jwt>` with scope `documents:upload`
- **Required Headers:** `Authorization: Bearer <jwt>` (do not manually set multipart `Content-Type`)
- **Request Body:** `multipart/form-data` with single file under field name `document` (PNG, JPG/JPEG, or single-page PDF, max 5 MB)
- **Success (`200 OK`, `Cache-Control: no-store`):**
  ```json
  {
    "success": true,
    "message": "Document uploaded and validated successfully",
    "data": {
      "storedFilename": "<uuid>.png",
      "originalFilename": "contract.png",
      "mimeType": "image/png",
      "sizeBytes": 174586,
      "uploadedAt": "2026-12-23T06:00:00.000Z",
      "preprocessing": { "applied": true, "skipped": false, "operations": [] },
      "tempFileCleanedUp": true
    }
  }
  ```
- **Error Responses:** `400` (missing file, bad magic bytes, corrupted image, multipage/encrypted/malformed PDF, multiple files), `401` (missing/invalid/expired JWT), `403` (insufficient scope), `413` (> 5 MB), `415` (unsupported extension or MIME mismatch), `429` (rate limit exceeded).

### 4. `POST /api/v1/vision/analyze`
- **Auth:** Required — `Authorization: Bearer <jwt>` with scope `documents:extract`
- **Request Body:** `multipart/form-data` with single file under field name `document`
- **Success (`200 OK`, `Cache-Control: no-store`):** Diagnostic Gemini Vision text summary + upload/preprocessing metadata.
- **Error Responses:** Same validation/auth errors as `/upload`, plus `502` (upstream Gemini error), `503` (model unavailable or concurrency limit reached), `504` (Gemini timeout).

### 5. `POST /api/v1/extract`
- **Auth:** Required — `Authorization: Bearer <jwt>` with scope `documents:extract`
- **Optional Header (Service Clients Only):** `X-Encrypted-Response: true` (requires JWT scope `documents:extract:encrypted`; returns `403` before AI execution if unauthorized)
- **Request Body:** `multipart/form-data` with single file under field name `document`
- **Success — Default (`200 OK`, `Cache-Control: no-store`, Exact Mandatory Assessment Schema):**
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
- **Success — Authorized Encrypted Envelope (`X-Encrypted-Response: true` + `documents:extract:encrypted`):**
  ```json
  {
    "encrypted": true,
    "algorithm": "aes-256-gcm",
    "version": 1,
    "iv": "<base64 12-byte random IV>",
    "authTag": "<base64 16-byte GCM auth tag>",
    "ciphertext": "<base64 encrypted UTF-8 JSON>",
    "aad": "tenancy_contract:v1"
  }
  ```
- **Error Responses:** `400`, `401`, `403`, `413`, `415`, `429`, `502`, `503`, `504` (all structured JSON `{ "success": false, "message": "..." }`).

---

## G. Security

- **JWT Authentication & Scopes:** `jsonwebtoken` with explicit `algorithms: ["HS256"]` pinning (blocks `"alg": "none"` and algorithm confusion), enforcing `iss`, `aud`, `exp`, and `nbf`. Returns `401` for missing/malformed/invalid/expired tokens and `403` for insufficient scopes (`documents:upload`, `documents:extract`, `documents:extract:encrypted`). Frontend holds the short-lived JWT in React memory only (never `localStorage`).
- **Startup `scrypt` Credential Verification:** Configured passwords are hashed once on startup using Node's memory-hard `crypto.scryptSync` (`N=16384, r=8, p=1`, 16-byte random salt) and verified via `crypto.timingSafeEqual`. Variable-length usernames are normalized into equal-length 32-byte digests strictly for constant-time comparison (SHA-256 is not used as a password hash), and unknown usernames execute a dummy `scryptSync` pass.
- **AES-256-GCM Authenticated Encryption:** Implemented via `node:crypto` with startup-validated 32-byte `ENCRYPTION_KEY`, unique random 12-byte IV per call, 16-byte GCM authentication tag, and AAD (`tenancy_contract:v1`). Any tampering of ciphertext, IV, authTag, AAD, or key fails decryption immediately. `ENCRYPTION_KEY` is never exposed to the browser, and no public `/decrypt` endpoint is exposed (avoiding decryption-oracle attacks).
- **File & Single-Page PDF Security:** 5 MB size cap, single-file cap, MIME-to-extension map, sanitized original names + `crypto.randomUUID()` disk names, 8-byte magic-byte checks, `pdf-lib` single-page / non-encrypted / non-malformed PDF verification, and Sharp `25 MP` `limitInputPixels` pixel-bomb protection.
- **Abuse Protection, Headers & Proxy Hygiene:** Env-configurable in-memory rate limiters (IP brute-force protection on `/auth/token`, subject/IP limits on `/upload` and `/extract`), in-flight concurrency limiter (`MAX_CONCURRENT_EXTRACTIONS`), strict `ALLOWED_ORIGINS` CORS, Helmet (API CSP, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, production-only HSTS), `Cache-Control: no-store`, and `TRUST_PROXY=0` default (prevents forged `X-Forwarded-For` IP spoofing locally).
- **Temp Cleanup & PII-Safe Logging:** Path-confined `cleanupFile()` deletes uploaded files **before** external Gemini calls and across all failure paths. Raw payloads, base64 blobs, PII, and secrets are never logged; `logSanitizer.js` redacts Bearer tokens, JWTs, hex keys, data URIs, base64 strings, configured secret literals, and CRLF characters; production 5xx errors mask internals.
- **HTTPS / TLS Deployment Readiness:** Local development uses plain HTTP and is not transport-encrypted. In production, terminate TLS 1.2+/1.3 at a reverse proxy/load balancer, enforce HTTP→HTTPS redirection, set `NODE_ENV=production` (enables HSTS), and set `TRUST_PROXY=1` only behind one trusted proxy that overwrites `X-Forwarded-For`.

### Honest Security Limitations
1. **Stateless Architecture (No Persistence at Rest):** Because uploaded files are deleted before Gemini calls and results are not persisted to disk/DB, persistent encryption at rest is not claimed; AES-256-GCM protects service-to-service API envelopes.
2. **Static Credentials & Stateless JWTs:** `.env`-configured demo/service credentials do not provide multi-user RBAC, MFA, or pre-expiry server-side JWT revocation.
3. **Single-Instance Rate Limiting:** In-memory limiters are not shared across horizontally scaled replicas and reset on process restart.
4. **Static Encryption Key:** No automated KMS key rotation yet (`version: 1` supports future `keyId` versioning).

---

## H. AI Model & Design Decisions

- **Why a Vision-Language Model (Gemini) over Hybrid OCR + LLM:** UAE tenancy contracts contain side-by-side RTL Arabic and LTR English tables, mixed numerals, and stamps. Traditional OCR engines frequently scramble bidirectional reading order before text reaches an LLM parser. A multimodal VLM reads visual layout and bilingual script jointly in a single low-latency pass (~2.5–4 s) with low per-page cost and zero local GPU/Tesseract/PaddleOCR binary maintenance.
- **Why `gemini-3.5-flash-lite`:** Supports native PNG, JPEG, and PDF `inlineData`, deterministic `temperature: 0`, and native `responseJsonSchema` enforcement via `@google/genai`, with `GEMINI_MODEL` env-configurable for future upgrades.
- **Why Sharp Preprocessing:** Corrects EXIF smartphone orientation, downscales large images inside `2048 px` preserving aspect ratio, and conservatively enhances only low-light/low-contrast scans (`stats()`-driven) without degrading crisp documents—while reading files into bounded Buffers to prevent Windows `libvips` `EBUSY` file locks.
- **Why Zod Validation on Top of Gemini JSON Schema:** External AI responses are untrusted boundaries; Zod `.strict()` guarantees exact property names, real UTC calendar dates (rejecting `2027-02-30`), finite numeric rent, and `null => confidence: 0.0` before data reaches clients.
- **Interpreting Confidence Scores & Known AI Limitations:** Verbalized LLM confidence scores are **AI-estimated review indicators, not statistically calibrated probabilities**. Even after prompt refinement eliminated blanket `1.0` scores in broad testing, scores still cluster tightly in high bands (`0.95–0.99`) and can occasionally assign high confidence to minor punctuation discrepancies (e.g., ASCII `,` vs. Arabic `،`). Low-quality scans, handwritten Arabic, and occasional upstream Gemini `503` availability spikes are mitigated via Sharp preprocessing, manual Retry (zero blind auto-retries), and human-in-the-loop editing.

---

## I. Testing & Evaluation

Full evidence is documented in [docs/TESTING_REPORT.md](docs/TESTING_REPORT.md) and [samples/EVALUATION_EVIDENCE.md](samples/EVALUATION_EVIDENCE.md).

### Automated Testing & Build Results
- **Automated Test Suite (`node:test` across 12 test files):** **95 / 95 passed** (`22 suites`, `0 failed`, `7.55 s`).
- **Frontend Production Build (`npm --prefix frontend run build`):** **Passed in `1.15 s`** (`44 modules`, `23.31 kB` CSS, `261.21 kB` JS).
- **Supported Formats Verified:** PNG, JPG/JPEG, and single-page PDF (`pdf-lib` verified; multipage, encrypted, malformed PDFs, corrupted images, DOCX, spoofed magic bytes, multiple files, and `> 5 MB` files all rejected with zero leftover temp files).

### Committed Synthetic Sample Dataset (`samples/`)
Three clearly labelled fictional contracts with predefined expected JSON (`samples/expected-json/`) evaluated live against `gemini-3.5-flash-lite` (`samples/actual-json/`):
- `01_bilingual_tenancy_contract.png`: **10 / 10 exact match** (`4,521 ms`, leap year `2028-02-29` validated)
- `02_arabic_dominant_tenancy_contract.png`: **10 / 10 exact match** (`2,700 ms`, `3/3` absent English fields → `null` + `0`)
- `03_english_dominant_tenancy_contract.png`: **10 / 10 exact match** (`6,112 ms` after 1 manual retry on initial upstream `503`, `3/3` absent Arabic fields → `null` + `0`, security deposit distractor ignored)

### Milestone 17 Broad Live AI & Reliability Evaluation (10 Synthetic Cases)
- **9 completed live cases (`90` structured fields):** **89 / 90 (98.9%) exact match**, **90 / 90 (100.0%) normalized match** (1 Arabic `،` vs. ASCII `,` discrepancy on PDF), **63 / 63 (100%) English & common exact**, **26 / 27 (96.3%) Arabic exact**, **18 / 18 (100%) missing-field `null` + `0.0`**, **9 / 9 (100%) document classification** (including unrelated invoice → `unknown`).
- **Provider Reliability Transparency:** 1 case (`04_missing_fields`) remained inconclusive during the Milestone 17 test window due to repeated upstream `503 GEMINI_MODEL_UNAVAILABLE` errors; all deterministic failure modes (`429`, `500`→`502`, `502`, `503`, `504` timeout, bad API key, malformed JSON) are verified in `tests/reliability.test.js` with zero temp-file leaks and zero secret exposure.
- **Measured Performance:** Local `pdf-lib` (`~7 ms`) and Sharp (`83–360 ms` warm) are negligible compared to external Gemini latency (`2.54–3.94 s`).

---

## J. Future Improvements

1. **Statistical Confidence Calibration:** Incorporate token `logprobs`, secondary-OCR cross-checking, `raw_*_text` evidence verification, and Platt/temperature scaling on a labeled UAE contract validation set.
2. **Enhanced Arabic OCR & Deskewing:** Add optional geometric deskewing and secondary Arabic OCR fallback for heavily degraded or handwritten scans.
3. **KMS Key Management & Rotation:** Store `JWT_SECRET` and `ENCRYPTION_KEY` in AWS KMS / GCP KMS / Azure Key Vault with envelope `keyId` versioning for zero-downtime key rotation.
4. **Distributed Rate Limiting & Async Queueing:** Back rate limits with Redis/WAF and move extraction to an async worker queue (BullMQ/Cloud Tasks) with bounded exponential backoff for upstream `503` spikes.
5. **Multi-User Identity & Encrypted Audit History:** Replace static `.env` credentials with OAuth 2.0 / OIDC (or DB-backed Argon2id/scrypt accounts + refresh token rotation) and optional TTL-bounded AES-256-GCM encrypted audit storage.
6. **Production Observability & Data Residency:** Add structured PII-free OpenTelemetry metrics/alerts and evaluate regional Vertex AI or self-hosted VLMs (e.g., Qwen2.5-VL) for UAE PDPL data-residency compliance.
