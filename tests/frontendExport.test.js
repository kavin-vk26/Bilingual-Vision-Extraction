const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");

function makeSampleExtractionResult() {
    return {
        document_type: "tenancy_contract",
        processing_time_ms: 4812,
        extracted_fields: {
            contract_number: { value: "AJM-2026-004821", confidence: 0.99 },
            landlord_name_en: { value: "Tariq Al Mansoori", confidence: 0.96 },
            landlord_name_ar: { value: "طارق المنصوري", confidence: 0.95 },
            tenant_name_en: { value: "Suresh Nair", confidence: 0.97 },
            tenant_name_ar: { value: null, confidence: 0 },
            property_address_en: {
                value: "Apt 408, Al Nuaimiya Tower 2, Ajman, UAE",
                confidence: 0.94
            },
            property_address_ar: {
                value: "شقة 408، برج النعيمية 2، عجمان، الإمارات",
                confidence: 0.93
            },
            annual_rent_aed: { value: 38000, confidence: 0.98 },
            start_date: { value: "2027-01-01", confidence: 0.97 },
            end_date: { value: null, confidence: 0 },
            raw_arabic_text: "عقد إيجار طارق المنصوري شقة 408",
            raw_english_text: "TENANCY CONTRACT Tariq Al Mansoori Apt 408"
        },
        warnings: ["Lease end date missing.", "Tenant Arabic name missing."]
    };
}

// RFC 4180 CSV parser helper for verifying exported CSV rows accurately (including quoted newlines)
function parseRfc4180Csv(csvText) {
    const text = csvText.startsWith("\uFEFF") ? csvText.slice(1) : csvText;
    const rows = [];
    let currentRow = [];
    let currentCell = "";
    let inQuotes = false;

    for (let i = 0; i < text.length; i += 1) {
        const ch = text[i];
        const next = text[i + 1];

        if (inQuotes) {
            if (ch === '"' && next === '"') {
                currentCell += '"';
                i += 1;
            } else if (ch === '"') {
                inQuotes = false;
            } else {
                currentCell += ch;
            }
        } else if (ch === '"') {
            inQuotes = true;
        } else if (ch === ",") {
            currentRow.push(currentCell);
            currentCell = "";
        } else if (ch === "\r" && next === "\n") {
            currentRow.push(currentCell);
            rows.push(currentRow);
            currentRow = [];
            currentCell = "";
            i += 1;
        } else if (ch === "\n") {
            currentRow.push(currentCell);
            rows.push(currentRow);
            currentRow = [];
            currentCell = "";
        } else {
            currentCell += ch;
        }
    }

    if (currentCell.length > 0 || currentRow.length > 0) {
        currentRow.push(currentCell);
        rows.push(currentRow);
    }

    return rows;
}

describe("Frontend exportUtils.js — JSON and CSV export", () => {
    let review;
    let exportUtils;

    before(async () => {
        review = await import("../frontend/src/utils/reviewFields.js");
        exportUtils = await import("../frontend/src/utils/exportUtils.js");
    });

    it("exports exact assessment JSON schema with edited values, unchanged confidence, JSON null, Arabic Unicode, and no extra keys", () => {
        const original = makeSampleExtractionResult();
        const frozenOriginal = structuredClone(original);
        let edited = review.createEditableFieldsFromResult(original);

        edited = review.updateSingleField(edited, "landlord_name_en", "Tariq Al-Mansoori");
        edited = review.updateSingleField(edited, "landlord_name_ar", "طارق عبدالله المنصوري");
        edited = review.updateSingleField(edited, "annual_rent_aed", "41500");
        edited = review.updateSingleField(edited, "contract_number", "=FORMULA_SAFE_IN_JSON");

        const jsonString = exportUtils.serializeExportJson(original, edited);
        assert.ok(jsonString.includes("\n  "), "Expected pretty-printed indented JSON");

        const parsed = JSON.parse(jsonString);

        // Exact top-level keys only
        assert.deepEqual(Object.keys(parsed), [
            "document_type",
            "processing_time_ms",
            "extracted_fields",
            "warnings"
        ]);
        assert.equal(parsed.document_type, "tenancy_contract");
        assert.equal(parsed.processing_time_ms, 4812);
        assert.deepEqual(parsed.warnings, original.warnings);

        // Exact 12 extracted_fields keys, no frontend-only keys
        assert.deepEqual(Object.keys(parsed.extracted_fields), [
            ...review.STRUCTURED_FIELDS_CONFIG.map((f) => f.key),
            "raw_arabic_text",
            "raw_english_text"
        ]);
        for (const { key } of review.STRUCTURED_FIELDS_CONFIG) {
            assert.deepEqual(Object.keys(parsed.extracted_fields[key]), ["value", "confidence"]);
        }

        // Latest edited values + unchanged original confidence + JSON null + verbatim JSON text
        assert.equal(parsed.extracted_fields.landlord_name_en.value, "Tariq Al-Mansoori");
        assert.equal(parsed.extracted_fields.landlord_name_en.confidence, 0.96);
        assert.equal(parsed.extracted_fields.landlord_name_ar.value, "طارق عبدالله المنصوري");
        assert.equal(parsed.extracted_fields.landlord_name_ar.confidence, 0.95);
        assert.equal(parsed.extracted_fields.annual_rent_aed.value, 41500);
        assert.equal(parsed.extracted_fields.annual_rent_aed.confidence, 0.98);
        assert.equal(parsed.extracted_fields.contract_number.value, "=FORMULA_SAFE_IN_JSON");
        assert.equal(parsed.extracted_fields.tenant_name_ar.value, null);
        assert.equal(parsed.extracted_fields.end_date.value, null);
        assert.equal(parsed.extracted_fields.raw_arabic_text, original.extracted_fields.raw_arabic_text);
        assert.equal(parsed.extracted_fields.raw_english_text, original.extracted_fields.raw_english_text);

        // Original API response remains completely unmutated
        assert.deepEqual(original, frozenOriginal);
    });

    it("exports UTF-8 BOM CSV with 10 rows, review statuses, unchanged confidence, and RFC 4180 escaping for commas, quotes, and multiline addresses", () => {
        const original = makeSampleExtractionResult();
        let edited = review.createEditableFieldsFromResult(original);

        edited = review.updateSingleField(
            edited,
            "property_address_en",
            'Apt 408, "Al Nuaimiya" Tower 2\nAjman, UAE'
        );
        edited = review.updateSingleField(
            edited,
            "property_address_ar",
            "شقة 408، برج النعيمية 2\nعجمان، الإمارات"
        );
        edited = review.updateSingleField(edited, "landlord_name_en", "=SUM(A1:A2)");

        const csv = exportUtils.buildExportCsv(original, edited);
        assert.ok(csv.startsWith("\uFEFF"), "CSV must start with UTF-8 BOM for Excel Arabic support");

        const rows = parseRfc4180Csv(csv);
        assert.equal(rows.length, 11, "Expected 1 header row + 10 field rows");
        assert.deepEqual(rows[0], [
            "field_key",
            "field_label",
            "value",
            "confidence",
            "review_status"
        ]);

        const byKey = Object.fromEntries(rows.slice(1).map((r) => [r[0], r]));

        // Unedited AI extracted field
        assert.deepEqual(byKey.contract_number, [
            "contract_number",
            "Contract Number",
            "AJM-2026-004821",
            "0.99",
            "AI Extracted"
        ]);

        // Unedited Missing (null) field -> empty cell, status Missing
        assert.deepEqual(byKey.tenant_name_ar, [
            "tenant_name_ar",
            "Tenant Name (Arabic)",
            "",
            "0",
            "Missing"
        ]);

        // Formula-injection protection applied to untrusted text cell ONLY
        assert.equal(byKey.landlord_name_en[2], "'=SUM(A1:A2)");
        assert.equal(byKey.landlord_name_en[3], "0.96");
        assert.equal(byKey.landlord_name_en[4], "Manually Edited");

        // Multiline + commas + double quotes preserved cleanly in single CSV row
        assert.equal(
            byKey.property_address_en[2],
            'Apt 408, "Al Nuaimiya" Tower 2\nAjman, UAE'
        );
        assert.equal(byKey.property_address_en[4], "Manually Edited");
        assert.equal(
            byKey.property_address_ar[2],
            "شقة 408، برج النعيمية 2\nعجمان، الإمارات"
        );
        assert.equal(byKey.property_address_ar[4], "Manually Edited");

        // Numeric annual rent & confidence scores remain untouched (no leading quote)
        assert.deepEqual(byKey.annual_rent_aed, [
            "annual_rent_aed",
            "Annual Rent (AED)",
            "38000",
            "0.98",
            "AI Extracted"
        ]);
    });

    it("reflects field resets in subsequent JSON and CSV exports", () => {
        const original = makeSampleExtractionResult();
        let edited = review.createEditableFieldsFromResult(original);

        edited = review.updateSingleField(edited, "annual_rent_aed", "50000");
        assert.equal(
            exportUtils.buildExportJsonObject(original, edited).extracted_fields.annual_rent_aed.value,
            50000
        );

        edited = review.resetSingleField(edited, "annual_rent_aed", original);
        assert.equal(
            exportUtils.buildExportJsonObject(original, edited).extracted_fields.annual_rent_aed.value,
            38000
        );

        const rows = parseRfc4180Csv(exportUtils.buildExportCsv(original, edited));
        const rentRow = rows.find((r) => r[0] === "annual_rent_aed");
        assert.equal(rentRow[2], "38000");
        assert.equal(rentRow[4], "AI Extracted");
    });

    it("blocks JSON and CSV export with a field-specific error when edited values are invalid", () => {
        const original = makeSampleExtractionResult();
        let edited = review.createEditableFieldsFromResult(original);

        edited = review.updateSingleField(edited, "annual_rent_aed", "-250");
        edited = review.updateSingleField(edited, "start_date", "2027-02-29");

        assert.throws(
            () => exportUtils.serializeExportJson(original, edited),
            (err) => {
                assert.match(err.message, /Annual Rent \(AED\)/);
                assert.match(err.message, /Lease Start Date/);
                return true;
            }
        );

        assert.throws(
            () => exportUtils.buildExportCsv(original, edited),
            (err) => {
                assert.match(err.message, /Annual Rent \(AED\)/);
                return true;
            }
        );
    });

    it("generates timestamped filenames cleanly", () => {
        const sampleDate = new Date(2026, 11, 23, 6, 5, 9);
        assert.equal(
            exportUtils.buildExportFilename("json", sampleDate),
            "tenancy-extraction-2026-12-23-060509.json"
        );
        assert.equal(
            exportUtils.buildExportFilename("csv", sampleDate),
            "tenancy-extraction-2026-12-23-060509.csv"
        );
    });
});


describe("Export browser download lifecycle & rendered ExportControls UI", () => {
    let viteServer;
    let React;
    let renderToStaticMarkup;
    let ExportControls;
    let App;
    let exportUtils;

    before(async () => {
        const path = require("node:path");
        const { pathToFileURL } = require("node:url");
        const frontendDir = path.resolve(__dirname, "..", "frontend");

        const viteModule = await import(
            pathToFileURL(
                path.join(frontendDir, "node_modules", "vite", "dist", "node", "index.js")
            ).href
        );
        React = (
            await import(
                pathToFileURL(path.join(frontendDir, "node_modules", "react", "index.js")).href
            )
        ).default;
        const reactDomServer = await import(
            pathToFileURL(
                path.join(frontendDir, "node_modules", "react-dom", "server.node.js")
            ).href
        );
        renderToStaticMarkup = reactDomServer.renderToStaticMarkup;

        viteServer = await viteModule.createServer({
            root: frontendDir,
            server: { middlewareMode: true },
            appType: "custom",
            logLevel: "silent"
        });

        exportUtils = await viteServer.ssrLoadModule("/src/utils/exportUtils.js");
        ExportControls = (
            await viteServer.ssrLoadModule("/src/components/ExportControls.jsx")
        ).default;
        App = (await viteServer.ssrLoadModule("/src/App.jsx")).default;
    });

    it("renders Export JSON and Export CSV buttons disabled when no extraction result is available", () => {
        const appHtml = renderToStaticMarkup(React.createElement(App));
        assert.match(appHtml, /<button[^>]*disabled=""[^>]*>Export JSON<\/button>/);
        assert.match(appHtml, /<button[^>]*disabled=""[^>]*>Export CSV<\/button>/);
    });

    it("enables Export JSON and Export CSV buttons once extraction results exist and shows feedback", () => {
        const html = renderToStaticMarkup(
            React.createElement(ExportControls, {
                canExport: true,
                invalidFieldLabels: [],
                exportStatus: {
                    variant: "success",
                    message: "Exported tenancy-extraction-2026-12-23-060000.json"
                },
                onExportJson: () => {},
                onExportCsv: () => {},
                onDismissStatus: () => {}
            })
        );

        assert.match(html, /<button[^>]*>Export JSON<\/button>/);
        assert.match(html, /<button[^>]*>Export CSV<\/button>/);
        assert.ok(!html.includes('disabled=""'));
        assert.ok(html.includes("Exported tenancy-extraction-2026-12-23-060000.json"));
    });

    it("defers URL.revokeObjectURL until after download initiation rather than revoking synchronously", async () => {
        const originalDocument = globalThis.document;
        const originalCreateObjectURL = URL.createObjectURL;
        const originalRevokeObjectURL = URL.revokeObjectURL;

        const revokedUrls = [];
        let clickedFilename = "";
        let appended = false;
        let removed = false;

        globalThis.document = {
            createElement() {
                return {
                    style: {},
                    href: "",
                    download: "",
                    click() {
                        clickedFilename = this.download;
                    }
                };
            },
            body: {
                appendChild() {
                    appended = true;
                },
                removeChild() {
                    removed = true;
                }
            }
        };
        URL.createObjectURL = () => "blob:http://localhost:5173/test-export";
        URL.revokeObjectURL = (url) => {
            revokedUrls.push(url);
        };

        try {
            exportUtils.triggerBrowserDownload({
                content: '{"ok":true}',
                mimeType: "application/json;charset=utf-8",
                filename: "tenancy-extraction-2026-12-23-060000.json",
                revokeDelayMs: 30
            });

            assert.equal(appended, true);
            assert.equal(removed, true);
            assert.equal(clickedFilename, "tenancy-extraction-2026-12-23-060000.json");
            // Must NOT be revoked synchronously on the same tick
            assert.deepEqual(revokedUrls, []);

            await new Promise((resolve) => setTimeout(resolve, 60));
            assert.deepEqual(revokedUrls, ["blob:http://localhost:5173/test-export"]);
        } finally {
            globalThis.document = originalDocument;
            URL.createObjectURL = originalCreateObjectURL;
            URL.revokeObjectURL = originalRevokeObjectURL;
            await viteServer.close();
        }
    });
});
