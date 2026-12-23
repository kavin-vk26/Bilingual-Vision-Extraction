const fs = require("fs");
const os = require("os");
const path = require("path");
const { performance } = require("perf_hooks");
const sharp = require("sharp");

require("dotenv").config();

const { preprocessDocument } = require("../backend/services/imagePreprocessor.service");
const { extractTenancyContract } = require("../backend/services/extraction.service");
const {
    validateDeclaredFileType,
    verifyFileSignature
} = require("../backend/utils/fileValidation");
const {
    STRUCTURED_FIELD_KEYS
} = require("../backend/schemas/tenancyContract.schema");

const UPLOADS_DIR = path.resolve(__dirname, "..", "uploads");
const ENGLISH_AND_COMMON_KEYS = [
    "contract_number",
    "landlord_name_en",
    "tenant_name_en",
    "property_address_en",
    "annual_rent_aed",
    "start_date",
    "end_date"
];
const ARABIC_KEYS = [
    "landlord_name_ar",
    "tenant_name_ar",
    "property_address_ar"
];

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeArabicDigitsAndPunct(value) {
    if (typeof value !== "string") {
        return value;
    }
    const arabicIndic = "٠١٢٣٤٥٦٧٨٩";
    let out = "";
    for (const ch of value) {
        const idx = arabicIndic.indexOf(ch);
        out += idx >= 0 ? String(idx) : ch;
    }
    return out
        .replace(/،/g, ",")
        .replace(/\s+/g, " ")
        .trim();
}

async function renderSvgToTempPng(tempDir, filename, svgMarkup) {
    const outPath = path.join(tempDir, filename);
    const pngBuffer = await sharp(Buffer.from(svgMarkup, "utf8"))
        .png()
        .toBuffer();
    await fs.promises.writeFile(outPath, pngBuffer);
    return outPath;
}

async function createSyntheticExtraFixtures(tempDir) {
    // 1. Synthetic Arabic-only tenancy contract (strictly fictional)
    const arabicOnlyPath = await renderSvgToTempPng(
        tempDir,
        "synthetic_arabic_only.png",
        `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="650">
            <rect width="100%" height="100%" fill="#ffffff"/>
            <rect x="30" y="30" width="840" height="590" fill="none" stroke="#1e293b" stroke-width="2"/>
            <text x="450" y="90" font-family="Tahoma, Arial, sans-serif" font-size="30" font-weight="bold" text-anchor="middle" fill="#0f172a">عقد إيجار سكني</text>
            <text x="820" y="160" font-family="Tahoma, Arial, sans-serif" font-size="22" text-anchor="end" fill="#0f172a">رقم العقد: AJM-2027-774120</text>
            <text x="820" y="215" font-family="Tahoma, Arial, sans-serif" font-size="22" text-anchor="end" fill="#0f172a">اسم المؤجر: عبدالله المنصوري</text>
            <text x="820" y="270" font-family="Tahoma, Arial, sans-serif" font-size="22" text-anchor="end" fill="#0f172a">اسم المستأجر: سارة الخطيب</text>
            <text x="820" y="325" font-family="Tahoma, Arial, sans-serif" font-size="22" text-anchor="end" fill="#0f172a">عنوان العقار: شقة 210، برج الكورنيش، عجمان، الإمارات</text>
            <text x="820" y="380" font-family="Tahoma, Arial, sans-serif" font-size="22" text-anchor="end" fill="#0f172a">الإيجار السنوي: 45,000 درهم إماراتي سنوياً</text>
            <text x="820" y="435" font-family="Tahoma, Arial, sans-serif" font-size="22" text-anchor="end" fill="#0f172a">تاريخ بداية العقد: 2027-07-01</text>
            <text x="820" y="490" font-family="Tahoma, Arial, sans-serif" font-size="22" text-anchor="end" fill="#0f172a">تاريخ نهاية العقد: 2028-06-30</text>
            <text x="450" y="575" font-family="Tahoma, Arial, sans-serif" font-size="15" text-anchor="middle" fill="#64748b">نموذج تجريبي افتراضي لأغراض الاختبار البرمجي فقط</text>
        </svg>`
    );

    // 2. Synthetic English-only tenancy contract (strictly fictional)
    const englishOnlyPath = await renderSvgToTempPng(
        tempDir,
        "synthetic_english_only.png",
        `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="650">
            <rect width="100%" height="100%" fill="#ffffff"/>
            <rect x="30" y="30" width="840" height="590" fill="none" stroke="#1e293b" stroke-width="2"/>
            <text x="450" y="90" font-family="Arial, sans-serif" font-size="28" font-weight="bold" text-anchor="middle" fill="#0f172a">RESIDENTIAL TENANCY CONTRACT</text>
            <text x="70" y="160" font-family="Arial, sans-serif" font-size="21" fill="#0f172a">Contract Number: DXB-2027-550319</text>
            <text x="70" y="215" font-family="Arial, sans-serif" font-size="21" fill="#0f172a">Landlord Name: Vikram Patel</text>
            <text x="70" y="270" font-family="Arial, sans-serif" font-size="21" fill="#0f172a">Tenant Name: Elena Morales</text>
            <text x="70" y="325" font-family="Arial, sans-serif" font-size="21" fill="#0f172a">Property Address: Unit 704, Creek Horizon Tower 1, Dubai, UAE</text>
            <text x="70" y="380" font-family="Arial, sans-serif" font-size="21" fill="#0f172a">Annual Rent: AED 62,000 per year (Security Deposit: AED 5,000)</text>
            <text x="70" y="435" font-family="Arial, sans-serif" font-size="21" fill="#0f172a">Lease Start Date: 2027-08-01</text>
            <text x="70" y="490" font-family="Arial, sans-serif" font-size="21" fill="#0f172a">Lease End Date: 2028-07-31</text>
            <text x="450" y="575" font-family="Arial, sans-serif" font-size="14" text-anchor="middle" fill="#64748b">Synthetic test document strictly for software evaluation</text>
        </svg>`
    );

    // 3. Synthetic unrelated document (commercial invoice, strictly fictional)
    const invoicePath = await renderSvgToTempPng(
        tempDir,
        "synthetic_unrelated_invoice.png",
        `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600">
            <rect width="100%" height="100%" fill="#ffffff"/>
            <rect x="30" y="30" width="840" height="540" fill="none" stroke="#1e293b" stroke-width="2"/>
            <text x="450" y="90" font-family="Arial, sans-serif" font-size="28" font-weight="bold" text-anchor="middle" fill="#0f172a">TAX INVOICE</text>
            <text x="70" y="160" font-family="Arial, sans-serif" font-size="20" fill="#0f172a">Invoice No: INV-2027-9012</text>
            <text x="70" y="210" font-family="Arial, sans-serif" font-size="20" fill="#0f172a">Vendor: Gulf Office Supplies LLC</text>
            <text x="70" y="260" font-family="Arial, sans-serif" font-size="20" fill="#0f172a">Item: Ergonomic Desk Chairs x 4 — AED 3,200</text>
            <text x="70" y="310" font-family="Arial, sans-serif" font-size="20" fill="#0f172a">VAT (5%): AED 160 | Total Due: AED 3,360</text>
            <text x="70" y="360" font-family="Arial, sans-serif" font-size="20" fill="#0f172a">Invoice Date: 2027-04-12</text>
        </svg>`
    );

    return { arabicOnlyPath, englishOnlyPath, invoicePath };
}

function buildTestCases(extraFixtures) {
    // Ground-truth expectations established STRICTLY BEFORE live extraction
    return [
        {
            id: "00_appendix_page3_bilingual",
            scenario: "Clean bilingual Arabic-English (Assessment Appendix Page 3)",
            filePath: path.join(UPLOADS_DIR, "00_assessment_original_appendix_page3.png"),
            mimeType: "image/png",
            expectedDocumentType: "tenancy_contract",
            expectedFields: {
                contract_number: "AJM-2026-004821",
                landlord_name_en: "Tariq Al Mansoori",
                landlord_name_ar: "طارق المنصوري",
                tenant_name_en: "Suresh Nair",
                tenant_name_ar: "سوريش ناير",
                property_address_en: "Apt 408, Al Nuaimiya Tower 2, Ajman, UAE",
                property_address_ar: "شقة 408، برج النعيمية 2، عجمان، الإمارات",
                annual_rent_aed: 38000,
                start_date: "2027-01-01",
                end_date: "2027-12-31"
            }
        },
        {
            id: "01_bilingual_clean_png",
            scenario: "Clean bilingual Arabic-English baseline (PNG)",
            filePath: path.join(UPLOADS_DIR, "01_bilingual_clean.png"),
            mimeType: "image/png",
            expectedDocumentType: "tenancy_contract",
            expectedFields: {
                contract_number: "DXB-2027-001842",
                landlord_name_en: "Mariam Hassan",
                landlord_name_ar: "مريم حسن",
                tenant_name_en: "Omar Khalid",
                tenant_name_ar: "عمر خالد",
                property_address_en: "Flat 1206, Marina View Residence, Dubai, UAE",
                property_address_ar: "شقة ١٢٠٦، مارينا فيو، دبي، الإمارات",
                annual_rent_aed: 72500,
                start_date: "2027-02-15",
                end_date: "2028-02-14"
            }
        },
        {
            id: "01_bilingual_clean_pdf",
            scenario: "Clean bilingual Arabic-English baseline (Single-Page PDF)",
            filePath: path.join(UPLOADS_DIR, "01_bilingual_clean.pdf"),
            mimeType: "application/pdf",
            expectedDocumentType: "tenancy_contract",
            expectedFields: {
                contract_number: "DXB-2027-001842",
                landlord_name_en: "Mariam Hassan",
                landlord_name_ar: "مريم حسن",
                tenant_name_en: "Omar Khalid",
                tenant_name_ar: "عمر خالد",
                property_address_en: "Flat 1206, Marina View Residence, Dubai, UAE",
                property_address_ar: "شقة ١٢٠٦، مارينا فيو، دبي، الإمارات",
                annual_rent_aed: 72500,
                start_date: "2027-02-15",
                end_date: "2028-02-14"
            }
        },
        {
            id: "02_bilingual_skewed",
            scenario: "Slightly skewed bilingual contract + leap year date",
            filePath: path.join(UPLOADS_DIR, "02_bilingual_skewed.png"),
            mimeType: "image/png",
            expectedDocumentType: "tenancy_contract",
            expectedFields: {
                contract_number: "SHJ-2027-000638",
                landlord_name_en: "Khalid Abdullah",
                landlord_name_ar: "خالد عبدالله",
                tenant_name_en: "Ananya Rao",
                tenant_name_ar: "أنانيا راو",
                property_address_en: "Villa 17, Al Zahia, Sharjah, UAE",
                property_address_ar: "فيلا ١٧، الزاهية، الشارقة، الإمارات",
                annual_rent_aed: 96000,
                start_date: "2027-03-01",
                end_date: "2028-02-29"
            }
        },
        {
            id: "03_bilingual_low_contrast",
            scenario: "Low-contrast / faded bilingual scan",
            filePath: path.join(UPLOADS_DIR, "03_bilingual_low_contrast.png"),
            mimeType: "image/png",
            expectedDocumentType: "tenancy_contract",
            expectedFields: {
                contract_number: "AUH-2027-004205",
                landlord_name_en: "Noura Al Mazrouei",
                landlord_name_ar: "نورة المزروعي",
                tenant_name_en: "Daniel Joseph",
                tenant_name_ar: "دانيال جوزيف",
                property_address_en: "Building C, Apartment 905, Al Reem Island, Abu Dhabi, UAE",
                property_address_ar: "المبنى ج، شقة ٩٠٥، جزيرة الريم، أبوظبي، الإمارات",
                annual_rent_aed: 84000,
                start_date: "2027-04-01",
                end_date: "2028-03-31"
            }
        },
        {
            id: "04_missing_fields",
            scenario: "Missing structured fields (landlord_ar, annual_rent_aed, end_date = null)",
            filePath: path.join(UPLOADS_DIR, "04_missing_fields.png"),
            mimeType: "image/png",
            expectedDocumentType: "tenancy_contract",
            expectedFields: {
                contract_number: "AJM-2027-008111",
                landlord_name_en: "Hamad Rashid",
                landlord_name_ar: null,
                tenant_name_en: "Priya Menon",
                tenant_name_ar: "بريا مينون",
                property_address_en: "Al Jurf 2, Building 6, Apartment 302, Ajman, UAE",
                property_address_ar: "الجرف ٢، بناية ٦، شقة ٣٠٢، عجمان، الإمارات",
                annual_rent_aed: null,
                start_date: "2027-05-10",
                end_date: null
            }
        },
        {
            id: "05_mixed_missing_blur",
            scenario: "Mixed Arabic-English with missing English fields & blur",
            filePath: path.join(UPLOADS_DIR, "05_arabic_english_mixed_missing.png"),
            mimeType: "image/png",
            expectedDocumentType: "tenancy_contract",
            expectedFields: {
                contract_number: "RAK-2027-000092",
                landlord_name_en: null,
                landlord_name_ar: "سالم الشامسي",
                tenant_name_en: "Fatima Noor",
                tenant_name_ar: "فاطمة نور",
                property_address_en: null,
                property_address_ar: "ميناء العرب، رأس الخيمة، الإمارات",
                annual_rent_aed: 54000,
                start_date: "2027-06-01",
                end_date: "2028-05-31"
            }
        },
        {
            id: "06_arabic_only_synthetic",
            scenario: "Arabic-only synthetic tenancy contract",
            filePath: extraFixtures.arabicOnlyPath,
            mimeType: "image/png",
            expectedDocumentType: "tenancy_contract",
            expectedFields: {
                contract_number: "AJM-2027-774120",
                landlord_name_en: null,
                landlord_name_ar: "عبدالله المنصوري",
                tenant_name_en: null,
                tenant_name_ar: "سارة الخطيب",
                property_address_en: null,
                property_address_ar: "شقة 210، برج الكورنيش، عجمان، الإمارات",
                annual_rent_aed: 45000,
                start_date: "2027-07-01",
                end_date: "2028-06-30"
            }
        },
        {
            id: "07_english_only_synthetic",
            scenario: "English-only synthetic tenancy contract (with security deposit distractor)",
            filePath: extraFixtures.englishOnlyPath,
            mimeType: "image/png",
            expectedDocumentType: "tenancy_contract",
            expectedFields: {
                contract_number: "DXB-2027-550319",
                landlord_name_en: "Vikram Patel",
                landlord_name_ar: null,
                tenant_name_en: "Elena Morales",
                tenant_name_ar: null,
                property_address_en: "Unit 704, Creek Horizon Tower 1, Dubai, UAE",
                property_address_ar: null,
                annual_rent_aed: 62000,
                start_date: "2027-08-01",
                end_date: "2028-07-31"
            }
        },
        {
            id: "08_unrelated_invoice",
            scenario: "Unrelated document (synthetic commercial invoice)",
            filePath: extraFixtures.invoicePath,
            mimeType: "image/png",
            expectedDocumentType: "unknown",
            expectedFields: {
                contract_number: null,
                landlord_name_en: null,
                landlord_name_ar: null,
                tenant_name_en: null,
                tenant_name_ar: null,
                property_address_en: null,
                property_address_ar: null,
                annual_rent_aed: null,
                start_date: null,
                end_date: null
            }
        }
    ];
}

async function runEvaluation() {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "bve-eval-"));
    const results = [];
    const invalidDocChecks = [];

    try {
        const extraFixtures = await createSyntheticExtraFixtures(tempDir);
        const testCases = buildTestCases(extraFixtures);

        // First verify corrupted & unsupported documents are rejected locally BEFORE Gemini
        const corruptedPath = path.join(UPLOADS_DIR, "corrupted.png");
        try {
            await preprocessDocument(corruptedPath, "image/png");
            invalidDocChecks.push({ id: "corrupted_png", rejected: false });
        } catch (err) {
            invalidDocChecks.push({
                id: "corrupted_png",
                rejected: true,
                status: err.status,
                message: err.message
            });
        }

        const docxPath = path.join(UPLOADS_DIR, "unsupported_tenancy_contract_test.docx");
        const docxCheck = validateDeclaredFileType(
            path.basename(docxPath),
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        );
        const fakePdfSig = await verifyFileSignature(
            path.join(UPLOADS_DIR, "fake.pdf"),
            "application/pdf"
        );
        invalidDocChecks.push({
            id: "unsupported_docx",
            rejected: !docxCheck.valid,
            reason: docxCheck.reason
        });
        invalidDocChecks.push({
            id: "fake_pdf_magic_bytes",
            rejected: !fakePdfSig.valid,
            detectedMime: fakePdfSig.detectedMime
        });

        for (let i = 0; i < testCases.length; i += 1) {
            const tc = testCases[i];
            if (i > 0) {
                await sleep(1500);
            }

            const totalStart = performance.now();
            const preStart = performance.now();
            const processed = await preprocessDocument(tc.filePath, tc.mimeType);
            const preprocessMs = Math.round(performance.now() - preStart);

            let actual = null;
            let apiError = null;
            const aiStart = performance.now();

            try {
                actual = await extractTenancyContract({
                    buffer: processed.buffer,
                    mimeType: processed.mimeType,
                    startTime: totalStart
                });
            } catch (err) {
                apiError = {
                    status: err.status || 500,
                    code: err.code || "ERROR",
                    message: err.message
                };
            }

            const geminiAndValidationMs = Math.round(performance.now() - aiStart);
            const totalMs = Math.round(performance.now() - totalStart);

            if (apiError) {
                console.log(`[API FAILURE] ${tc.id}: ${apiError.status} ${apiError.code} — ${apiError.message}`);
                results.push({
                    id: tc.id,
                    scenario: tc.scenario,
                    mimeType: tc.mimeType,
                    preprocessMs,
                    geminiAndValidationMs,
                    totalMs,
                    apiError,
                    actual: null
                });
                continue;
            }

            const fieldComparisons = {};
            let exactMatches = 0;
            let normalizedMatches = 0;

            for (const key of STRUCTURED_FIELD_KEYS) {
                const expectedVal = tc.expectedFields[key];
                const actualField = actual.extracted_fields[key];
                const actualVal = actualField.value;
                const confidence = actualField.confidence;

                const exactMatch = actualVal === expectedVal;
                const normalizedMatch =
                    exactMatch ||
                    normalizeArabicDigitsAndPunct(actualVal) ===
                        normalizeArabicDigitsAndPunct(expectedVal);

                if (exactMatch) exactMatches += 1;
                if (normalizedMatch) normalizedMatches += 1;

                fieldComparisons[key] = {
                    expected: expectedVal,
                    actual: actualVal,
                    confidence,
                    exactMatch,
                    normalizedMatch,
                    isExpectedNull: expectedVal === null
                };
            }

            const docTypeCorrect = actual.document_type === tc.expectedDocumentType;
            console.log(
                `[OK] ${tc.id} | type=${actual.document_type} (${docTypeCorrect ? "MATCH" : "MISMATCH"}) | exact=${exactMatches}/10 | norm=${normalizedMatches}/10 | pre=${preprocessMs}ms | ai=${geminiAndValidationMs}ms`
            );

            results.push({
                id: tc.id,
                scenario: tc.scenario,
                mimeType: tc.mimeType,
                preprocessingOperations: processed.preprocessing.operations,
                preprocessMs,
                geminiAndValidationMs,
                totalMs,
                processingTimeMsReported: actual.processing_time_ms,
                apiError: null,
                expectedDocumentType: tc.expectedDocumentType,
                actualDocumentType: actual.document_type,
                docTypeCorrect,
                exactMatches,
                normalizedMatches,
                warningsCount: actual.warnings.length,
                warnings: actual.warnings,
                rawArabicLength: actual.extracted_fields.raw_arabic_text.length,
                rawEnglishLength: actual.extracted_fields.raw_english_text.length,
                fieldComparisons
            });
        }

        // Aggregate statistics
        const succeeded = results.filter((r) => !r.apiError);
        const apiFailures = results.filter((r) => Boolean(r.apiError));

        let totalFields = 0;
        let totalExact = 0;
        let totalNormalized = 0;
        let englishTotal = 0;
        let englishExact = 0;
        let arabicTotal = 0;
        let arabicExact = 0;
        let arabicNormalized = 0;
        let missingExpectedTotal = 0;
        let missingExactNull = 0;

        // Confidence score analysis (non-null actual values across tenancy contracts)
        const nonNullConfidences = [];
        const correctNonNullConfidences = [];
        const incorrectNonNullConfidences = [];
        const confidentlyIncorrect = [];
        const correctLowConfidence = [];
        let exactOnePointZeroCount = 0;

        for (const r of succeeded) {
            for (const key of STRUCTURED_FIELD_KEYS) {
                const fc = r.fieldComparisons[key];
                totalFields += 1;
                if (fc.exactMatch) totalExact += 1;
                if (fc.normalizedMatch) totalNormalized += 1;

                if (ENGLISH_AND_COMMON_KEYS.includes(key)) {
                    englishTotal += 1;
                    if (fc.exactMatch) englishExact += 1;
                } else if (ARABIC_KEYS.includes(key)) {
                    arabicTotal += 1;
                    if (fc.exactMatch) arabicExact += 1;
                    if (fc.normalizedMatch) arabicNormalized += 1;
                }

                if (fc.isExpectedNull) {
                    missingExpectedTotal += 1;
                    if (fc.actual === null && fc.confidence === 0) {
                        missingExactNull += 1;
                    }
                }

                if (fc.actual !== null) {
                    nonNullConfidences.push(fc.confidence);
                    if (fc.confidence === 1) {
                        exactOnePointZeroCount += 1;
                    }
                    if (fc.exactMatch) {
                        correctNonNullConfidences.push(fc.confidence);
                        if (fc.confidence < 0.85) {
                            correctLowConfidence.push({
                                caseId: r.id,
                                field: key,
                                value: fc.actual,
                                confidence: fc.confidence
                            });
                        }
                    } else {
                        incorrectNonNullConfidences.push(fc.confidence);
                        if (fc.confidence >= 0.85) {
                            confidentlyIncorrect.push({
                                caseId: r.id,
                                field: key,
                                expected: fc.expected,
                                actual: fc.actual,
                                normalizedMatch: fc.normalizedMatch,
                                confidence: fc.confidence
                            });
                        }
                    }
                }
            }
        }

        const avg = (arr) =>
            arr.length ? Number((arr.reduce((s, v) => s + v, 0) / arr.length).toFixed(3)) : null;

        const summary = {
            evaluatedAt: new Date().toISOString(),
            model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
            totalLiveCases: testCases.length,
            succeededCases: succeeded.length,
            apiFailureCount: apiFailures.length,
            docTypeMatches: succeeded.filter((r) => r.docTypeCorrect).length,
            fieldAccuracy: {
                totalFields,
                exactMatches: totalExact,
                exactAccuracyPct: totalFields ? Number(((totalExact / totalFields) * 100).toFixed(1)) : 0,
                normalizedMatches: totalNormalized,
                normalizedAccuracyPct: totalFields ? Number(((totalNormalized / totalFields) * 100).toFixed(1)) : 0,
                englishAndCommonExact: `${englishExact}/${englishTotal}`,
                arabicExact: `${arabicExact}/${arabicTotal}`,
                arabicNormalized: `${arabicNormalized}/${arabicTotal}`,
                missingFieldsNullAndZeroConf: `${missingExactNull}/${missingExpectedTotal}`
            },
            confidenceEvaluation: {
                nonNullFieldCount: nonNullConfidences.length,
                countEqualOnePointZero: exactOnePointZeroCount,
                pctEqualOnePointZero: nonNullConfidences.length
                    ? Number(((exactOnePointZeroCount / nonNullConfidences.length) * 100).toFixed(1))
                    : 0,
                minConfidence: nonNullConfidences.length ? Math.min(...nonNullConfidences) : null,
                maxConfidence: nonNullConfidences.length ? Math.max(...nonNullConfidences) : null,
                meanCorrectConfidence: avg(correctNonNullConfidences),
                meanIncorrectConfidence: avg(incorrectNonNullConfidences),
                confidentlyIncorrect,
                correctLowConfidence
            },
            invalidDocChecks,
            results
        };

        const outDir = path.resolve(__dirname, "..", "temp");
        fs.mkdirSync(outDir, { recursive: true });
        const outPath = path.join(outDir, "milestone17-ai-eval-results.json");
        fs.writeFileSync(outPath, JSON.stringify(summary, null, 2), "utf8");

        console.log("\n=== EVALUATION SUMMARY ===");
        console.log(JSON.stringify({
            model: summary.model,
            succeededCases: summary.succeededCases,
            apiFailureCount: summary.apiFailureCount,
            docTypeMatches: summary.docTypeMatches,
            fieldAccuracy: summary.fieldAccuracy,
            confidenceEvaluation: summary.confidenceEvaluation,
            invalidDocChecks: summary.invalidDocChecks
        }, null, 2));
        console.log("Detailed results saved to:", outPath);
    } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
}

runEvaluation().catch((err) => {
    console.error("Evaluation failed:", err.message);
    process.exit(1);
});
