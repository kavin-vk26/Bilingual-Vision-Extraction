# Synthetic Sample Dataset — Expected vs. Actual Extraction Evidence

> **Strictly Synthetic Data:** All contracts in `samples/contracts/` contain fictional names, addresses, and contract numbers generated solely for technical evaluation.
> **Evaluation Integrity:** All files in `samples/expected-json/` were generated **before** running the live Gemini extraction pipeline and were never edited after observing actual responses. Raw verbatim pipeline outputs are stored in `samples/actual-json/`.

- **Model:** `gemini-3.5-flash-lite` (`@google/genai`, `temperature: 0`, native JSON Schema + Zod `.strict()`)
- **Evaluated At:** `2026-12-23`

## Summary Table

| Sample Contract | Scenario | Type Match | Structured Field Exact Match | Processing Time | Warnings | Run Notes |
| --- | --- | --- | --- | --- | --- | --- |
| [`01_bilingual_tenancy_contract.png`](contracts/01_bilingual_tenancy_contract.png) | Clean bilingual Arabic–English + leap year `2028-02-29` | Match (`tenancy_contract`) | **10 / 10** | 4,521 ms | 0 | Succeeded on initial pass |
| [`02_arabic_dominant_tenancy_contract.png`](contracts/02_arabic_dominant_tenancy_contract.png) | Arabic-dominant (English fields absent) | Match (`tenancy_contract`) | **10 / 10** | 2,700 ms | 0 | Succeeded on initial pass (`3/3` missing EN fields → `null` + `0`) |
| [`03_english_dominant_tenancy_contract.png`](contracts/03_english_dominant_tenancy_contract.png) | English-dominant + security deposit distractor (`AED 4,000`) | Match (`tenancy_contract`) | **10 / 10** | 6,112 ms | 0 | Initial upstream `503`; succeeded on 1 manual retry (`3/3` missing AR fields → `null` + `0`) |
| **Total** | **3 synthetic contracts** | **3 / 3 (100%)** | **30 / 30 (100%)** | **2.70 – 6.11 s** | **0** | All 3 outputs passed Zod `.strict()` schema validation |

---

## Field-Level Comparison

### 1. `01_bilingual_tenancy_contract`
- **Files:** [`contracts/01_bilingual_tenancy_contract.png`](contracts/01_bilingual_tenancy_contract.png) · [`expected-json/01_bilingual_tenancy_contract.expected.json`](expected-json/01_bilingual_tenancy_contract.expected.json) · [`actual-json/01_bilingual_tenancy_contract.actual.json`](actual-json/01_bilingual_tenancy_contract.actual.json)
- **Processing Time:** `4,521 ms` | **Warnings:** None
- **Raw Text Observation:** All Arabic and English content was captured, though the model omitted line-break spaces between adjacent table lines in `raw_arabic_text` / `raw_english_text` and echoed the English footer line at the end of `raw_arabic_text`. All 10 structured fields matched verbatim.

| Field | Expected | Actual | Confidence | Exact Match |
| --- | --- | --- | --- | --- |
| `contract_number` | `AJM-2027-104215` | `AJM-2027-104215` | 1.0 | Match |
| `landlord_name_en` | `Rashid Al Suwaidi` | `Rashid Al Suwaidi` | 1.0 | Match |
| `landlord_name_ar` | `راشد السويدي` | `راشد السويدي` | 1.0 | Match |
| `tenant_name_en` | `Meera Krishnan` | `Meera Krishnan` | 1.0 | Match |
| `tenant_name_ar` | `ميرا كريشنان` | `ميرا كريشنان` | 1.0 | Match |
| `property_address_en` | `Apt 512, Al Khor Tower 3, Ajman, UAE` | `Apt 512, Al Khor Tower 3, Ajman, UAE` | 0.98 | Match |
| `property_address_ar` | `شقة 512، برج الخور 3، عجمان، الإمارات` | `شقة 512، برج الخور 3، عجمان، الإمارات` | 0.98 | Match |
| `annual_rent_aed` | `42000` | `42000` | 0.98 | Match |
| `start_date` | `2027-03-01` | `2027-03-01` | 1.0 | Match |
| `end_date` | `2028-02-29` | `2028-02-29` | 1.0 | Match |

---

### 2. `02_arabic_dominant_tenancy_contract`
- **Files:** [`contracts/02_arabic_dominant_tenancy_contract.png`](contracts/02_arabic_dominant_tenancy_contract.png) · [`expected-json/02_arabic_dominant_tenancy_contract.expected.json`](expected-json/02_arabic_dominant_tenancy_contract.expected.json) · [`actual-json/02_arabic_dominant_tenancy_contract.actual.json`](actual-json/02_arabic_dominant_tenancy_contract.actual.json)
- **Processing Time:** `2,700 ms` | **Warnings:** None
- **Bilingual Behavior Verified:** Zero cross-language translation — `landlord_name_en`, `tenant_name_en`, and `property_address_en` returned `null` (`0` confidence) and `raw_english_text` returned `""`.

| Field | Expected | Actual | Confidence | Exact Match |
| --- | --- | --- | --- | --- |
| `contract_number` | `SHJ-2027-209841` | `SHJ-2027-209841` | 0.98 | Match |
| `landlord_name_en` | `null` | `null` | 0 | Match |
| `landlord_name_ar` | `فهد المزروعي` | `فهد المزروعي` | 0.98 | Match |
| `tenant_name_en` | `null` | `null` | 0 | Match |
| `tenant_name_ar` | `ليلى الحسن` | `ليلى الحسن` | 0.98 | Match |
| `property_address_en` | `null` | `null` | 0 | Match |
| `property_address_ar` | `شقة 304، برج النخيل، الشارقة، الإمارات` | `شقة 304، برج النخيل، الشارقة، الإمارات` | 0.96 | Match |
| `annual_rent_aed` | `48000` | `48000` | 0.95 | Match |
| `start_date` | `2027-04-01` | `2027-04-01` | 0.98 | Match |
| `end_date` | `2028-03-31` | `2028-03-31` | 0.98 | Match |

---

### 3. `03_english_dominant_tenancy_contract`
- **Files:** [`contracts/03_english_dominant_tenancy_contract.png`](contracts/03_english_dominant_tenancy_contract.png) · [`expected-json/03_english_dominant_tenancy_contract.expected.json`](expected-json/03_english_dominant_tenancy_contract.expected.json) · [`actual-json/03_english_dominant_tenancy_contract.actual.json`](actual-json/03_english_dominant_tenancy_contract.actual.json)
- **Processing Time:** `6,112 ms` (after 1 manual retry following an initial transient upstream `503`) | **Warnings:** None
- **Bilingual & Financial Behavior Verified:** Correctly extracted `annual_rent_aed: 65000` (ignoring the `AED 4,000` refundable security deposit distractor), returned `null` (`0` confidence) for all three absent Arabic fields, and returned `raw_arabic_text: ""`.

| Field | Expected | Actual | Confidence | Exact Match |
| --- | --- | --- | --- | --- |
| `contract_number` | `DXB-2027-318904` | `DXB-2027-318904` | 0.99 | Match |
| `landlord_name_en` | `Nadia Mansour` | `Nadia Mansour` | 0.99 | Match |
| `landlord_name_ar` | `null` | `null` | 0 | Match |
| `tenant_name_en` | `Arjun Deshmukh` | `Arjun Deshmukh` | 0.99 | Match |
| `tenant_name_ar` | `null` | `null` | 0 | Match |
| `property_address_en` | `Unit 809, Creekside Residence, Dubai, UAE` | `Unit 809, Creekside Residence, Dubai, UAE` | 0.99 | Match |
| `property_address_ar` | `null` | `null` | 0 | Match |
| `annual_rent_aed` | `65000` | `65000` | 0.99 | Match |
| `start_date` | `2027-05-01` | `2027-05-01` | 0.99 | Match |
| `end_date` | `2028-04-30` | `2028-04-30` | 0.99 | Match |
