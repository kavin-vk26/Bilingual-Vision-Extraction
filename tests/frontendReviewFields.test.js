const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");

function makeOriginalResult() {
    return {
        document_type: "tenancy_contract",
        processing_time_ms: 4200,
        extracted_fields: {
            contract_number: { value: "AJM-2026-004821", confidence: 0.99 },
            landlord_name_en: { value: "Tariq Al Mansoori", confidence: 0.96 },
            landlord_name_ar: { value: "طارق المنصوري", confidence: 0.95 },
            tenant_name_en: { value: "Suresh Nair", confidence: 0.97 },
            tenant_name_ar: { value: null, confidence: 0 },
            property_address_en: {
                value: "Apt 408, Al Nuaimiya Tower 2, Ajman, UAE",
                confidence: 0.92
            },
            property_address_ar: {
                value: "شقة 408، برج النعيمية 2، عجمان، الإمارات",
                confidence: 0.91
            },
            annual_rent_aed: { value: 38000, confidence: 0.98 },
            start_date: { value: "2027-01-01", confidence: 0.97 },
            end_date: { value: "2027-12-31", confidence: 0.97 },
            raw_arabic_text: "عقد إيجار رقم العقد AJM-2026-004821",
            raw_english_text: "TENANCY CONTRACT AJM-2026-004821"
        },
        warnings: ["Tenant Arabic name missing."]
    };
}

describe("Frontend Human-in-the-Loop reviewFields.js helpers", () => {
    let review;

    before(async () => {
        review = await import("../frontend/src/utils/reviewFields.js");
    });

    it("initializes all 10 editable fields without mutating the original API response", () => {
        const original = makeOriginalResult();
        const frozenSnapshot = structuredClone(original);
        const draft = review.createEditableFieldsFromResult(original);

        assert.equal(Object.keys(draft).length, 10);
        assert.equal(draft.contract_number, "AJM-2026-004821");
        assert.equal(draft.landlord_name_ar, "طارق المنصوري");
        assert.equal(draft.tenant_name_ar, "");
        assert.equal(draft.annual_rent_aed, "38000");
        assert.equal(draft.start_date, "2027-01-01");
        assert.deepEqual(review.getModifiedFieldKeys(draft, original), []);
        assert.deepEqual(original, frozenSnapshot);
    });

    it("tracks edits across all 10 fields including Arabic, English, and null fields without changing confidence", () => {
        const original = makeOriginalResult();
        let draft = review.createEditableFieldsFromResult(original);

        draft = review.updateSingleField(draft, "contract_number", "AJM-2026-999999");
        draft = review.updateSingleField(draft, "landlord_name_en", "Tariq Al-Mansoori");
        draft = review.updateSingleField(draft, "landlord_name_ar", "طارق عبدالله المنصوري");
        draft = review.updateSingleField(draft, "tenant_name_en", "Suresh K. Nair");
        draft = review.updateSingleField(draft, "tenant_name_ar", "سوريش ناير");
        draft = review.updateSingleField(draft, "property_address_en", "Apt 409, Ajman, UAE");
        draft = review.updateSingleField(draft, "property_address_ar", "شقة 409، عجمان، الإمارات");
        draft = review.updateSingleField(draft, "annual_rent_aed", "40000");
        draft = review.updateSingleField(draft, "start_date", "2027-02-01");
        draft = review.updateSingleField(draft, "end_date", "2028-02-29");

        const modifiedKeys = review.getModifiedFieldKeys(draft, original);
        assert.equal(modifiedKeys.length, 10);

        // Original AI response and all original confidence scores remain 100% untouched
        assert.equal(original.extracted_fields.contract_number.value, "AJM-2026-004821");
        assert.equal(original.extracted_fields.contract_number.confidence, 0.99);
        assert.equal(original.extracted_fields.tenant_name_ar.value, null);
        assert.equal(original.extracted_fields.tenant_name_ar.confidence, 0);
        assert.equal(original.extracted_fields.annual_rent_aed.confidence, 0.98);
    });

    it("validates annual_rent_aed: empty -> null, valid -> number, negative/invalid -> rejected", () => {
        assert.deepEqual(review.validateEditedField("annual_rent_aed", ""), {
            valid: true,
            value: null,
            error: ""
        });
        assert.deepEqual(review.validateEditedField("annual_rent_aed", "   "), {
            valid: true,
            value: null,
            error: ""
        });
        assert.deepEqual(review.validateEditedField("annual_rent_aed", "38500.5"), {
            valid: true,
            value: 38500.5,
            error: ""
        });

        const negativeCheck = review.validateEditedField("annual_rent_aed", "-500");
        assert.equal(negativeCheck.valid, false);
        assert.match(negativeCheck.error, /non-negative number/i);

        const textCheck = review.validateEditedField("annual_rent_aed", "AED 38000");
        assert.equal(textCheck.valid, false);
        assert.match(textCheck.error, /non-negative number/i);
    });

    it("preserves dates strictly in YYYY-MM-DD without timezone shifts and validates leap years", () => {
        assert.deepEqual(review.validateEditedField("start_date", "2027-01-01"), {
            valid: true,
            value: "2027-01-01",
            error: ""
        });
        assert.deepEqual(review.validateEditedField("end_date", "2028-02-29"), {
            valid: true,
            value: "2028-02-29",
            error: ""
        });
        assert.deepEqual(review.validateEditedField("end_date", ""), {
            valid: true,
            value: null,
            error: ""
        });

        const invalidLeap = review.validateEditedField("end_date", "2027-02-29");
        assert.equal(invalidLeap.valid, false);
        assert.match(invalidLeap.error, /YYYY-MM-DD/i);
    });

    it("supports resetting an individual field and Reset All cleanly", () => {
        const original = makeOriginalResult();
        let draft = review.createEditableFieldsFromResult(original);

        draft = review.updateSingleField(draft, "landlord_name_ar", "اسم جديد");
        draft = review.updateSingleField(draft, "annual_rent_aed", "41000");
        draft = review.updateSingleField(draft, "tenant_name_ar", "سوريش ناير");
        assert.deepEqual(review.getModifiedFieldKeys(draft, original), [
            "landlord_name_ar",
            "tenant_name_ar",
            "annual_rent_aed"
        ]);

        // Reset only annual_rent_aed
        draft = review.resetSingleField(draft, "annual_rent_aed", original);
        assert.equal(draft.annual_rent_aed, "38000");
        assert.deepEqual(review.getModifiedFieldKeys(draft, original), [
            "landlord_name_ar",
            "tenant_name_ar"
        ]);

        // Reset All
        draft = review.resetAllFields(original);
        assert.equal(draft.landlord_name_ar, "طارق المنصوري");
        assert.equal(draft.tenant_name_ar, "");
        assert.deepEqual(review.getModifiedFieldKeys(draft, original), []);
    });

    it("clears editing state cleanly when a new extraction result replaces the previous one", () => {
        const firstResult = makeOriginalResult();
        let draft = review.createEditableFieldsFromResult(firstResult);
        draft = review.updateSingleField(draft, "contract_number", "EDITED-123");
        assert.deepEqual(review.getModifiedFieldKeys(draft, firstResult), ["contract_number"]);

        // Re-extracting same file or switching to new document recreates draft from fresh result
        const reExtractedResult = makeOriginalResult();
        reExtractedResult.processing_time_ms = 3900;
        const freshDraft = review.createEditableFieldsFromResult(reExtractedResult);

        assert.equal(freshDraft.contract_number, "AJM-2026-004821");
        assert.deepEqual(review.getModifiedFieldKeys(freshDraft, reExtractedResult), []);
    });
});


describe("Rendered React UI — bilingual direction, multiline addresses & accessibility", () => {
    let viteServer;
    let React;
    let renderToStaticMarkup;
    let ExtractionResults;
    let App;
    let review;

    before(async () => {
        const path = require("node:path");
        const { pathToFileURL } = require("node:url");
        const frontendDir = path.resolve(__dirname, "..", "frontend");

        const viteModule = await import(
            pathToFileURL(path.join(frontendDir, "node_modules", "vite", "dist", "node", "index.js")).href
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

        review = await viteServer.ssrLoadModule("/src/utils/reviewFields.js");
        ExtractionResults = (
            await viteServer.ssrLoadModule("/src/components/ExtractionResults.jsx")
        ).default;
        App = (await viteServer.ssrLoadModule("/src/App.jsx")).default;
    });

    it("renders paired Arabic labels, RTL/LTR attributes, multiline address textareas, and all 10 labeled fields", async () => {
        const result = makeOriginalResult();
        result.extracted_fields.property_address_en.value =
            "Building C, Apartment 905, Al Reem Island, Abu Dhabi, United Arab Emirates";
        result.extracted_fields.property_address_ar.value =
            "المبنى ج، شقة ٩٠٥، جزيرة الريم، أبوظبي، الإمارات العربية المتحدة";

        const editedFields = review.createEditableFieldsFromResult(result);
        const html = renderToStaticMarkup(
            React.createElement(ExtractionResults, {
                result,
                editedFields,
                onFieldChange: () => {},
                onResetField: () => {},
                onResetAll: () => {}
            })
        );

        // 3 semantic fieldset groups + bilingual legends
        assert.match(html, /Contract &amp; Parties/);
        assert.match(html, /العقد والأطراف/);
        assert.match(html, /Property Address/);
        assert.match(html, /عنوان العقار/);
        assert.match(html, /Financials &amp; Lease Term/);

        // All 10 labels & matching IDs present
        for (const field of review.STRUCTURED_FIELDS_CONFIG) {
            assert.ok(
                html.includes(`for="extract-field-${field.key}"`),
                `Missing label for ${field.key}`
            );
            assert.ok(
                html.includes(`id="extract-field-${field.key}"`),
                `Missing control id for ${field.key}`
            );
        }

        // Paired Arabic labels & RTL direction on Arabic fields
        assert.ok(html.includes("اسم المؤجر"));
        assert.ok(html.includes("اسم المستأجر"));
        assert.ok(html.includes("عنوان العقار"));
        assert.match(
            html,
            /<input[^>]*id="extract-field-landlord_name_ar"[^>]*dir="rtl"[^>]*lang="ar"/
        );
        assert.match(
            html,
            /<input[^>]*id="extract-field-landlord_name_en"[^>]*dir="ltr"[^>]*lang="en"/
        );

        // Multiline <textarea> controls for both English and Arabic property addresses
        assert.match(
            html,
            /<textarea[^>]*id="extract-field-property_address_en"[^>]*dir="ltr"[^>]*lang="en"/
        );
        assert.match(
            html,
            /<textarea[^>]*id="extract-field-property_address_ar"[^>]*dir="rtl"[^>]*lang="ar"/
        );

        // Separate raw text boxes with explicit dir/lang
        assert.match(html, /<pre class="raw-text-box raw-text-box--rtl" dir="rtl" lang="ar">/);
        assert.match(html, /<pre class="raw-text-box raw-text-box--ltr" dir="ltr" lang="en">/);
    });

    it("renders Manually Edited indicators, original AI value, unchanged confidence, and invalid rent ARIA alerts", () => {
        const result = makeOriginalResult();
        let editedFields = review.createEditableFieldsFromResult(result);
        editedFields = review.updateSingleField(editedFields, "contract_number", "AJM-EDITED-01");
        editedFields = review.updateSingleField(editedFields, "annual_rent_aed", "-500");

        const html = renderToStaticMarkup(
            React.createElement(ExtractionResults, {
                result,
                editedFields,
                onFieldChange: () => {},
                onResetField: () => {},
                onResetAll: () => {}
            })
        );

        assert.ok(html.includes("Manually Edited"));
        assert.ok(html.includes("Original AI value:"));
        assert.ok(html.includes("AJM-2026-004821"));
        assert.ok(html.includes("AI Est. 0.99"));
        assert.match(html, /id="extract-field-annual_rent_aed"[^>]*aria-invalid="true"/);
        assert.match(html, /id="extract-error-annual_rent_aed"[^>]*role="alert"/);
    });

    it("renders skip-to-main-workspace accessibility link and main landmark in App", async () => {
        const html = renderToStaticMarkup(React.createElement(App));
        assert.ok(html.includes('href="#main-workspace"'));
        assert.ok(html.includes('id="main-workspace"'));
        await viteServer.close();
    });
});
