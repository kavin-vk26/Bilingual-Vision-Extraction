const fs = require("fs");
const path = require("path");
const { performance } = require("perf_hooks");

require("dotenv").config();

const { preprocessDocument } = require("../backend/services/imagePreprocessor.service");
const { extractTenancyContract } = require("../backend/services/extraction.service");
const {
    STRUCTURED_FIELD_KEYS,
    tenancyContractSchema
} = require("../backend/schemas/tenancyContract.schema");

const SAMPLES_ROOT = path.resolve(__dirname, "..", "samples");
const CONTRACTS_DIR = path.join(SAMPLES_ROOT, "contracts");
const EXPECTED_DIR = path.join(SAMPLES_ROOT, "expected-json");
const ACTUAL_DIR = path.join(SAMPLES_ROOT, "actual-json");

const SAMPLE_SLUGS = [
    "01_bilingual_tenancy_contract",
    "02_arabic_dominant_tenancy_contract",
    "03_english_dominant_tenancy_contract"
];

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function evaluateCommittedSamples() {
    fs.mkdirSync(ACTUAL_DIR, { recursive: true });
    const rows = [];

    for (let i = 0; i < SAMPLE_SLUGS.length; i += 1) {
        if (i > 0) {
            await sleep(2500);
        }

        const slug = SAMPLE_SLUGS[i];
        const contractPath = path.join(CONTRACTS_DIR, `${slug}.png`);
        const expectedPath = path.join(EXPECTED_DIR, `${slug}.expected.json`);
        const actualPath = path.join(ACTUAL_DIR, `${slug}.actual.json`);

        const expected = JSON.parse(fs.readFileSync(expectedPath, "utf8"));
        const startTime = performance.now();
        const processed = await preprocessDocument(contractPath, "image/png");

        let actual = null;
        let error = null;
        try {
            actual = await extractTenancyContract({
                buffer: processed.buffer,
                mimeType: processed.mimeType,
                startTime
            });
        } catch (err) {
            error = {
                status: err.status || 500,
                code: err.code || "ERROR",
                message: err.message
            };
        }

        if (error) {
            console.log(`[API ERROR] ${slug}: ${error.status} ${error.code} — ${error.message}`);
            rows.push({ slug, ok: false, error });
            continue;
        }

        // Save actual verbatim model response (never replacing with expected JSON)
        fs.writeFileSync(actualPath, `${JSON.stringify(actual, null, 2)}\n`, "utf8");

        const schemaValid = tenancyContractSchema.safeParse(actual).success;
        let exactMatches = 0;
        const fieldDetails = {};

        for (const key of STRUCTURED_FIELD_KEYS) {
            const expVal = expected.extracted_fields[key].value;
            const actVal = actual.extracted_fields[key].value;
            const conf = actual.extracted_fields[key].confidence;
            const match = actVal === expVal;
            if (match) exactMatches += 1;
            fieldDetails[key] = {
                expected: expVal,
                actual: actVal,
                confidence: conf,
                exactMatch: match
            };
        }

        console.log(
            `[OK] ${slug} | schema=${schemaValid} | type=${actual.document_type} | exact=${exactMatches}/10 | time=${actual.processing_time_ms}ms | warnings=${actual.warnings.length}`
        );

        rows.push({
            slug,
            ok: true,
            schemaValid,
            documentTypeExpected: expected.document_type,
            documentTypeActual: actual.document_type,
            exactMatches,
            processingTimeMs: actual.processing_time_ms,
            warnings: actual.warnings,
            rawArabicLength: actual.extracted_fields.raw_arabic_text.length,
            rawEnglishLength: actual.extracted_fields.raw_english_text.length,
            fieldDetails
        });
    }

    // Write clean Markdown evidence summary
    const lines = [
        "# Synthetic Sample Dataset — Expected vs. Actual Extraction Evidence",
        "",
        "> **Strictly Synthetic Data:** All contracts in `samples/contracts/` contain fictional names, addresses, and contract numbers generated solely for technical evaluation.",
        "> **Evaluation Integrity:** All files in `samples/expected-json/` were generated **before** running the Gemini extraction pipeline and were never edited after observing actual responses. Raw verbatim pipeline outputs are stored in `samples/actual-json/`.",
        "",
        `- **Model:** \`${process.env.GEMINI_MODEL || "gemini-3.5-flash-lite"}\``,
        `- **Evaluated At:** \`${new Date().toISOString()}\``,
        "",
        "## Summary Table",
        "",
        "| Sample Contract | Type Match | Structured Field Exact Match | Processing Time | Warnings | Status |",
        "| --- | --- | --- | --- | --- | --- |"
    ];

    for (const r of rows) {
        if (!r.ok) {
            lines.push(
                `| \`${r.slug}.png\` | — | — | — | — | Upstream API error (${r.error.status}: ${r.error.code}) |`
            );
            continue;
        }
        const typeMatch = r.documentTypeActual === r.documentTypeExpected ? "Match (`tenancy_contract`)" : `Mismatch (\`${r.documentTypeActual}\`)`;
        lines.push(
            `| \`${r.slug}.png\` | ${typeMatch} | **${r.exactMatches} / 10** | ${r.processingTimeMs} ms | ${r.warnings.length} | Completed (Schema valid: ${r.schemaValid}) |`
        );
    }

    lines.push("", "## Field-Level Comparison", "");

    for (const r of rows) {
        lines.push(`### \`${r.slug}\``, "");
        if (!r.ok) {
            lines.push(`- **API Failure:** HTTP ${r.error.status} (\`${r.error.code}\`) — ${r.error.message}`, "");
            continue;
        }
        lines.push(
            `- **Contract Image:** [\`contracts/${r.slug}.png\`](contracts/${r.slug}.png)`,
            `- **Expected JSON:** [\`expected-json/${r.slug}.expected.json\`](expected-json/${r.slug}.expected.json)`,
            `- **Actual JSON:** [\`actual-json/${r.slug}.actual.json\`](actual-json/${r.slug}.actual.json)`,
            `- **Processing Time:** \`${r.processingTimeMs} ms\` | **Raw Arabic chars:** ${r.rawArabicLength} | **Raw English chars:** ${r.rawEnglishLength} | **Warnings:** ${r.warnings.length ? r.warnings.join("; ") : "None"}`,
            "",
            "| Field | Expected | Actual | Confidence | Exact Match |",
            "| --- | --- | --- | --- | --- |"
        );

        for (const key of STRUCTURED_FIELD_KEYS) {
            const fd = r.fieldDetails[key];
            const fmt = (v) => (v === null ? "`null`" : String(v));
            lines.push(
                `| \`${key}\` | ${fmt(fd.expected)} | ${fmt(fd.actual)} | ${fd.confidence} | ${fd.exactMatch ? "Match" : "Mismatch"} |`
            );
        }
        lines.push("");
    }

    const evidencePath = path.join(SAMPLES_ROOT, "EVALUATION_EVIDENCE.md");
    fs.writeFileSync(evidencePath, `${lines.join("\n")}\n`, "utf8");
    console.log("Saved evaluation evidence to:", evidencePath);
}

evaluateCommittedSamples().catch((err) => {
    console.error("Sample evaluation failed:", err.message);
    process.exit(1);
});
