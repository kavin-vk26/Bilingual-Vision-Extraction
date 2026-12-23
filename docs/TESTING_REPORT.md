# Final Testing, AI Quality & Reliability Report — Bilingual Vision Extraction

> **Privacy Notice:** All test documents used in this evaluation are strictly synthetic or derived from the assessment's synthetic Appendix Page 3 sample. No real personal contracts, government IDs, credentials, or API keys are included in this report.

---

## 1. Testing Methodology

Verification was executed across five complementary layers without weakening any security control or modifying existing local sample documents:

1. **Automated End-to-End Functional Tests (`tests/e2e.test.js`):** Exercised the full 14-step lifecycle (`POST /api/v1/auth/token` → client validation/preview classification → protected `POST /api/v1/extract` → immutable result + manual editing → invalid-edit export guard → single-field reset → schema-exact JSON & UTF-8 BOM CSV export → Reset All → sign-out `401` verification → manual retry recovery after `503`) across both **PNG** and **single-page PDF** documents using mocked Gemini responses.
2. **Live AI Extraction Accuracy & Confidence Evaluation (`scripts/evaluate-ai-accuracy.js`):** Established expected ground-truth values **before** invoking the live Gemini Vision API (`gemini-3.5-flash-lite`) across 10 synthetic/appendix test cases (clean bilingual PNG & PDF, skewed, low-contrast, missing fields, mixed missing + blur, Arabic-only, English-only, and an unrelated commercial invoice), plus 3 local pre-AI invalid-document rejection checks.
3. **Deterministic Gemini Reliability Tests (`tests/reliability.test.js`, `tests/gemini.service.test.js`, `tests/extraction.test.js`, `tests/frontendExtractionApi.test.js`):** Verified HTTP `429`, `500`, `502`, `503`, `504` timeouts, invalid API keys, malformed/empty/Markdown-fenced/incomplete model responses, unsupported file types, near-maximum `~4.8 MB` uploads, `> 5 MB` rejections, and concurrent bursts with zero automatic retry loops and zero temp-file leaks.
4. **Security Regression Suite (`tests/security.test.js`, `tests/server.test.js`):** Verified HS256 JWT enforcement (`401`/`403`, algorithm pinning, `iss`/`aud`/`exp`), startup `scrypt` login, AES-256-GCM encryption + tampering detection + `documents:extract:encrypted` scope boundary, `pdf-lib` single-page/multipage/encrypted/malformed PDF checks, full upload security matrix, rate limiting + `TRUST_PROXY=0` `X-Forwarded-For` anti-spoofing, concurrency limits, Helmet/CORS/HSTS, production error masking, and log redaction.
5. **Frontend Production Build & Local Performance Measurements:** Verified `npm --prefix frontend run build` and empirically separated local `pdf-lib` + Sharp preprocessing latency from external Gemini provider latency.

---

## 2. Test Environment

| Component | Version / Configuration |
| --- | --- |
| Operating System | Windows (PowerShell 5.1) |
| Node.js / npm | `v24.15.0` / `11.12.1` |
| Backend Framework | Express `5.3.0`, Helmet `9.0.0`, CORS `2.8.6`, Multer `2.5.0` |
| Validation & Crypto | Zod `4.6.7`, `pdf-lib` `1.17.1`, `jsonwebtoken` `9.0.3`, Node built-in `node:crypto` (`scrypt`, `aes-256-gcm`) |
| Image Preprocessing | Sharp `0.35.6` (`libvips 8.18.8`, `IMAGE_MAX_DIMENSION=2048`, `IMAGE_MAX_PIXELS=25000000`) |
| Vision AI SDK & Model | `@google/genai` `3.12.0` — `gemini-3.5-flash-lite` (`temperature: 0`, `GEMINI_TIMEOUT_MS=30000`) |
| Frontend Build | React `19`, Vite `6.4.6` |
| Test Runner | Node.js built-in `node:test` / `node:assert/strict` |

---

## 3. Automated Test Cases & Outcomes

All **12 active automated suites** passed with **0 failures** (`tests/upload.test.js` and local `uploads/` sample files were intentionally left unmodified):

| Test Suite | Tests | Status | Focus |
| --- | --- | --- | --- |
| `tests/e2e.test.js` | 3 | Pass | Full 14-step PNG & single-page PDF workflow + manual retry recovery |
| `tests/reliability.test.js` | 3 | Pass | Gemini `429`/`500`/`502`/`503`/`504`/bad-key/malformed matrix, `~4.8 MB` vs `>5 MB`, concurrency burst |
| `tests/security.test.js` | 18 | Pass | Env validation, log sanitizer, HS256 JWT, `scrypt` login, AES-256-GCM, `pdf-lib`, upload matrix, rate/concurrency, `TRUST_PROXY=0` anti-spoofing, Helmet/CORS/HSTS |
| `tests/server.test.js` | 8 | Pass | `/api/v1/health`, CORS, `100kb` JSON limit, JSON `404`, prod vs. dev 500 masking |
| `tests/imagePreprocessor.test.js` | 8 | Pass | Normal, low-light, low-contrast, EXIF-rotated/skewed, large resize, corrupted, pixel-bomb, PDF passthrough |
| `tests/gemini.service.test.js` | 8 | Pass | Mocked Gemini PNG/JPEG/PDF `inlineData`, errors, timeouts, temp cleanup before Gemini |
| `tests/extraction.test.js` | 8 | Pass | Bilingual/Arabic-only/English-only/`unknown`, Zod `.strict()` + real calendar dates, controller cleanup |
| `tests/frontendValidation.test.js` | 8 | Pass | Client-side format/size/empty/multi-file checks & preview classification |
| `tests/frontendUploadApi.test.js` | 9 | Pass | Authenticated `FormData` upload against live Express `/api/v1/upload` |
| `tests/frontendExtractionApi.test.js` | 5 | Pass | Verbatim confidence/Unicode, `429`/`502`/`503`/`504` single-attempt guarantees, specific backend `429`/`503` message preservation |
| `tests/frontendReviewFields.test.js` | 9 | Pass | Editing 10 fields, rent/date validation, resets, rendered React SSR RTL/LTR & ARIA checks |
| `tests/frontendExport.test.js` | 8 | Pass | Schema-exact JSON, UTF-8 BOM + RFC 4180 + text-only formula-safe CSV, validation blocking, UI states, deferred URL revocation |
| **Total Automated Suite** | **95 / 95** | **100% Pass** | **22 suites, 0 failed (`7.55 s`)** |

- **Frontend Production Build (`npm --prefix frontend run build`):** Passed (`44 modules transformed`, zero errors).
- **Browser End-to-End Verification Status:** Automated SSR + live HTTP end-to-end tests passed across PNG and PDF workflows; interactive visual browser inspection was completed during Milestones 14–16 (including the polished `AuthPanel` sign-in/sign-out session strip). Re-verify live sign-in → extract → edit → export in your browser before recording the submission demo video.

---

## 4. Live AI Extraction Accuracy Results (`gemini-3.5-flash-lite`)

Ten synthetic/appendix live test cases were executed with `1.5 s` spacing (`scripts/evaluate-ai-accuracy.js`), followed by a **single manual retry** (`3 s` spacing) for the two cases that encountered transient upstream Gemini `503` errors.

### Per-Case Summary (Initial Pass + Single Controlled Retry)

| Case ID | Scenario | Status | Doc Type | Exact Match | Normalized Match | Preprocess (ms) | Gemini + Zod (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `00_appendix_page3_bilingual` | Assessment PDF Appendix Page 3 (PNG) | Completed | `tenancy_contract` (Match) | `10/10` | `10/10` | 95 | 3,941 |
| `01_bilingual_clean_png` | Clean bilingual baseline (PNG) | Completed | `tenancy_contract` (Match) | `10/10` | `10/10` | 280 | 3,087 |
| `01_bilingual_clean_pdf` | Clean bilingual baseline (PDF) | Completed | `tenancy_contract` (Match) | `9/10` | `10/10` | 3 | 2,849 |
| `02_bilingual_skewed` | Slightly skewed + leap year `2028-02-29` | Completed | `tenancy_contract` (Match) | `10/10` | `10/10` | 1,073 | 3,906 |
| `03_bilingual_low_contrast` | Low-contrast faded scan | Initial `503` → **Retry Completed** | `tenancy_contract` (Match) | `10/10` | `10/10` | 353 | 3,233 |
| `04_missing_fields` | Missing landlord AR, rent, end date | **Inconclusive** (upstream `503` on initial + retry) | — | — | — | 231–965 | — |
| `05_mixed_missing_blur` | Mixed AR/EN, missing EN fields + blur | Completed | `tenancy_contract` (Match) | `10/10` | `10/10` | 874 | 2,613 |
| `06_arabic_only_synthetic` | Arabic-only synthetic contract | Completed | `tenancy_contract` (Match) | `10/10` | `10/10` | 172 | 3,222 |
| `07_english_only_synthetic` | English-only + security deposit distractor | Completed | `tenancy_contract` (Match) | `10/10` | `10/10` | 132 | 3,111 |
| `08_unrelated_invoice` | Unrelated synthetic commercial invoice | Completed | `unknown` (Match) | `10/10` | `10/10` | 107 | 2,542 |

### Pre-AI Invalid & Unsupported Document Checks (Local Rejection Before Gemini)
- `corrupted.png` → Rejected locally (`400`, `"Unable to process image. The file may be corrupted or unreadable."`)
- `unsupported_tenancy_contract_test.docx` → Rejected locally (`415`, `"Unsupported file type..."`)
- `fake.pdf` → Rejected locally by magic-byte verification (`detectedMime: null`)

---

## 5. Field-Level Evaluation Results (Across 9 Completed Live Cases / 90 Fields)

| Metric | Result | Notes |
| --- | --- | --- |
| Document-Type Classification | **9 / 9 (100.0%)** | 8/8 contracts → `tenancy_contract`; 1/1 invoice → `unknown` |
| Overall Exact-Match Accuracy | **89 / 90 (98.9%)** | Only 1 character-level punctuation discrepancy |
| Overall Normalized Accuracy | **90 / 90 (100.0%)** | Normalizing Arabic comma `،` vs. ASCII `,` |
| English & Common Fields Exact | **63 / 63 (100.0%)** | Contract no., EN names/addresses, annual rent (ignoring deposit), ISO dates (incl. leap year `2028-02-29`) |
| Arabic Fields Exact | **26 / 27 (96.3%)** | 1 discrepancy on `01_bilingual_clean_pdf` (`property_address_ar`) |
| Missing-Field Handling (`null` + `0.0`) | **18 / 18 (100.0%)** | Verified across `05`, `06`, `07`, `08`; zero cross-language translation/hallucination |
| Upstream API Failures (Separate from AI Errors) | **3 / 12 calls (25%)** | Transient `503 GEMINI_MODEL_UNAVAILABLE` on `03` (recovered on retry) and `04` (inconclusive in this run) |

**Exact Field Discrepancy Recorded:**
- **`01_bilingual_clean_pdf` → `property_address_ar`:**
  - Expected: `شقة ١٢٠٦، مارينا فيو، دبي، الإمارات` (Arabic comma `،`, U+060C)
  - Actual: `شقة ١٢٠٦, مارينا فيو, دبي, الإمارات` (ASCII comma `,`, U+002C)
  - Reported Confidence: `0.95` (identical text semantically; failed strict codepoint equality due to PDF glyph extraction using ASCII commas).

---

## 6. Confidence Score Observations

Across the **72 non-null extracted fields** from the 9 completed live extractions (evaluated after refining Section 6 of `tenancyExtraction.prompt.js`):

- **Frequency of `1.0`:** **`0 / 72` (`0.0%`)** — the refined prompt eliminated blanket `1.0` scores across every tested document (prior to refinement, clean documents frequently emitted `1.0`).
- **Observed Confidence Range:** **`0.95` to `0.99`** (mean **`0.978`** on exact matches vs. **`0.95`** on the single punctuation mismatch).
- **Confidently Incorrect (strict exact match, confidence >= `0.85`):** **1 field** (`01_bilingual_clean_pdf.property_address_ar` at `0.95`, ASCII vs. Arabic comma).
- **Correct with Low Confidence (< `0.85`):** **0 fields**.
- **Critical Finding & Limitation:** Even without blanket `1.0` outputs, verbalized VLM confidence still exhibits a **narrow high-value cluster (`0.95–0.99`)** on skewed, blurred, and low-contrast scans (partly because Sharp preprocessing restores legibility and partly because LLM self-reported numbers are not statistically calibrated probabilities).
- **Policy Preserved:** Backend scores are never artificially clamped or jittered; the UI explicitly labels them as uncalibrated AI review indicators and provides human-in-the-loop editing.
- **Recommended Production Calibration:** Replace verbalized scores with token `logprobs` (where supported), secondary-OCR agreement checks, `raw_*_text` substring verification, Sharp image-quality features, and empirical Platt/temperature scaling on a labeled UAE contract validation set.

---

## 7. Gemini Reliability Findings

- **Live Provider Instability Observed:** Real testing encountered intermittent upstream `503 GEMINI_MODEL_UNAVAILABLE` responses on `gemini-3.5-flash-lite` (2 of 10 initial spaced calls; 1 of 2 retries). This validates our architectural decisions:
  - Never perform uncontrolled automatic retry loops that waste quota or hang requests.
  - Preserve the user's selected file and preview in the UI and provide an explicit manual **Retry Extraction** button.
  - Delete temporary files **before** calling Gemini so provider failures never leave sensitive files on disk.
- **Deterministic Failure Suite (`tests/reliability.test.js`):** All mocked failure paths (`429`, `500`→`502`, `502`, `503`, `504` timeout, invalid API key, empty/Markdown/malformed/incomplete JSON, unsupported DOCX) returned safe JSON messages, reset cleanly, exposed zero secrets in responses or logs, and left **0 temporary files** on disk.

---

## 8. Security Regression Results

All security controls passed regression testing in `tests/security.test.js` and `tests/server.test.js`:
- **Authentication & Authorization:** Missing/malformed/invalid-signature/wrong-alg (`HS384`)/wrong-`iss`/expired JWTs return `401`; valid tokens lacking required scope (including reviewer sessions requesting `X-Encrypted-Response: true`) return `403`; startup `scrypt` login handles variable-length usernames safely; sign-out clears in-memory session cleanly.
- **AES-256-GCM Encryption:** Bilingual JSON round-trip verified; unique 12-byte random IVs confirmed; invalid key lengths, tampered ciphertext, tampered authTag, tampered AAD, and wrong key all rejected; no public decryption endpoint exists; `ENCRYPTION_KEY` never exposed to frontend.
- **File Upload & PDF Security:** `pdf-lib` accepts single-page PDFs (verified across all 7 real synthetic PDFs in `uploads/`) and rejects multipage (`400`), encrypted (`400`), and malformed (`400`) PDFs; oversized > 5 MB (`413`), unsupported extensions (`415`), MIME mismatch (`415`), spoofed magic bytes (`400`), multiple files (`400`), and corrupted PNGs (`400`) all rejected with zero temp files left behind.
- **API Protection & Log Hygiene:** Strict CORS allowlist (`403`), rate limiting (`429` + `RateLimit-*` + `Retry-After`), **`TRUST_PROXY=0` forged `X-Forwarded-For` anti-spoofing**, concurrency limiting (`503` + clean slot recovery), hardened Helmet CSP/frameguard/referrer/production-only HSTS, `Cache-Control: no-store`, production 5xx masking, and verified log redaction of Bearer JWTs and hex keys.

---

## 9. Performance Observations

### Measured Breakdown (Local Processing vs. External Gemini Latency)

| Stage | Observed Latency | Notes |
| --- | --- | --- |
| `pdf-lib` Single-Page Validation (196 KB PDF) | **`~7 ms`** | Pure JS parsing; PDF passes through Sharp in `0 ms` |
| Sharp Preprocessing (170–504 KB PNGs, warm) | **`83 – 360 ms`** | Cold/downscale peak observed up to `1,073 ms` on skewed PNG |
| Gemini Vision API + Zod Validation | **`2,542 – 3,941 ms`** | Accounts for **~85%–99%** of total request duration |
| End-to-End Extraction Duration | **`2.85 s – 4.98 s`** | Dominated by external Gemini inference latency |
| Process Memory (RSS across 6 preprocessing runs) | **`75 MB → 95 MB`** | Stable bounded memory; zero OOM errors |
| Max Upload Boundary (`~4.8 MB` PDF vs. `> 5 MB`) | **Pass / `413`** | `~4.8 MB` succeeded cleanly; `> 5 MB` rejected with zero partial files |
| Concurrency Burst (`5` simultaneous vs. `maxConcurrent=2`) | **`2 × 200`, `3 × 503`** | In-flight counter cleanly returned to `0` with `0` temp files left |

**Bottleneck Analysis:** Local Node.js, Multer, `pdf-lib`, and Sharp processing add negligible overhead (`< 0.4 s` typical). End-to-end latency and availability are governed almost entirely by external Gemini provider response time and occasional `503` capacity spikes.

---

## 10. Defects Discovered & Fixed

1. **Defect #1 — Frontend `mapExtractionHttpError` masked specific backend `429` rate-limit and `503` concurrency-limit messages (`frontend/src/services/extractionApi.js`):**
   - **Cause:** `case 503` and `case 429` returned hardcoded Gemini-centric strings ignoring `payload.message`, so backend concurrency-cap `503` and API rate-limit `429` messages were overwritten with generic AI provider wording.
   - **Fix:** Updated `mapExtractionHttpError` to preserve safe backend `payload.message` text on `429` and `503` responses (preserving retryability and fallback wording when absent).
   - **Regression Test:** Added explicit assertion in `tests/frontendExtractionApi.test.js` (`95/95` passing).
2. **Defect #2 — Fixed `120 ms` sleep race in concurrency burst test under 12-way parallel CPU load (`tests/reliability.test.js`):**
   - **Cause:** Waiting a fixed `120 ms` for two parallel Sharp+Multer requests to enter the mocked Gemini handler timed out when all 12 test suites ran concurrently.
   - **Fix:** Replaced the sleep with a deterministic Promise barrier (`twoEnteredPromise`) that releases once both allowed requests enter the handler. Re-ran the full 12-suite run (`95/95` passing in `7.55 s`).

---

## 11. Known Limitations

1. **Upstream Gemini `503` Variability:** `04_missing_fields` hit transient `503 GEMINI_MODEL_UNAVAILABLE` on both attempts during this live test window (inconclusive in this run; missing-field `null`/`0.0` behavior was still verified 18/18 across cases `05`–`08`).
2. **Uncalibrated Confidence Dynamic Range:** Verbalized confidence stays narrowly clustered (`0.95–0.99`) even on skewed/blurred documents after Sharp enhancement.
3. **Minor Arabic Punctuation Variance on PDFs:** PDF text extraction may emit ASCII commas (`,`) instead of Arabic commas (`،`) in Arabic addresses.
4. **Static Single-Instance Security Controls:** `.env`-configured demo/service credentials (no user DB/OAuth/revocation blocklist), in-memory rate limiting (single instance, resets on restart), stateless pipeline (no persistent storage at rest), and static `ENCRYPTION_KEY` without automated KMS rotation.

---

## 12. Remaining Risks & Recommendations

- **Immediate (Pre-Submission):** Commit a clean `samples/` test-evidence folder containing 3+ synthetic contracts with expected vs. actual JSON output (keeping real personal data strictly excluded), and perform a final interactive browser walkthrough before recording the 2–3 minute demo video.
- **Production Hardening Roadmap:**
  1. Add an asynchronous job queue (BullMQ/Redis or Cloud Tasks) with bounded exponential backoff for transient provider `503`s.
  2. Replace static credentials with OAuth 2.0 / OIDC (or database-backed Argon2id/scrypt user accounts + rotating refresh tokens).
  3. Move rate limiting to Redis/WAF, move keys to cloud KMS/Secret Manager with `keyId` rotation, and evaluate Vertex AI (regional UAE/EU data residency) or self-hosted VLMs for UAE PDPL compliance.
