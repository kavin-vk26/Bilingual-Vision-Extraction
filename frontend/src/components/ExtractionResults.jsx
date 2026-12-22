const STRUCTURED_FIELDS_CONFIG = [
    { key: "contract_number", label: "Contract Number", dir: "ltr", lang: "en", format: "text" },
    { key: "landlord_name_en", label: "Landlord Name (English)", dir: "ltr", lang: "en", format: "text" },
    { key: "landlord_name_ar", label: "Landlord Name (Arabic)", dir: "rtl", lang: "ar", format: "text" },
    { key: "tenant_name_en", label: "Tenant Name (English)", dir: "ltr", lang: "en", format: "text" },
    { key: "tenant_name_ar", label: "Tenant Name (Arabic)", dir: "rtl", lang: "ar", format: "text" },
    { key: "property_address_en", label: "Property Address (English)", dir: "ltr", lang: "en", format: "text" },
    { key: "property_address_ar", label: "Property Address (Arabic)", dir: "rtl", lang: "ar", format: "text" },
    { key: "annual_rent_aed", label: "Annual Rent (AED)", dir: "ltr", lang: "en", format: "currency" },
    { key: "start_date", label: "Lease Start Date", dir: "ltr", lang: "en", format: "text" },
    { key: "end_date", label: "Lease End Date", dir: "ltr", lang: "en", format: "text" }
];

function formatFieldValue(value, format) {
    if (value === null || value === undefined) {
        return null;
    }
    if (format === "currency" && typeof value === "number") {
        return `AED ${value.toLocaleString("en-US")}`;
    }
    return String(value);
}

function getConfidenceTier(value, confidence) {
    if (value === null || value === undefined) {
        return "missing";
    }
    if (confidence >= 0.85) {
        return "high";
    }
    if (confidence >= 0.6) {
        return "medium";
    }
    return "low";
}

function ExtractionResults({ result }) {
    if (!result || !result.extracted_fields) {
        return null;
    }

    const { document_type, processing_time_ms, extracted_fields, warnings = [] } = result;
    const latencySeconds = (Number(processing_time_ms || 0) / 1000).toFixed(2);
    const isUnknown = document_type === "unknown";

    return (
        <section className="results-card" aria-labelledby="results-heading">
            <div className="results-card__header">
                <div>
                    <div className="results-card__title-row">
                        <h2 id="results-heading" className="results-card__title">
                            Extracted Contract Data
                        </h2>
                        <span
                            className={`status-pill ${
                                isUnknown ? "status-pill--loading" : "status-pill--uploaded"
                            }`}
                        >
                            {isUnknown ? "Unrelated Document (unknown)" : "Tenancy Contract"}
                        </span>
                    </div>
                    <p className="results-card__subtitle">
                        Extraction time: <strong>{latencySeconds}s</strong> ({processing_time_ms} ms)
                    </p>
                </div>
            </div>

            <div className="confidence-notice" role="note">
                <strong>AI-Estimated Review Indicators:</strong> Confidence scores are displayed
                directly from the AI model without modification and are{" "}
                <strong>not</strong> statistically calibrated probabilities. A score of{" "}
                <code>1.00</code> is not independently verified and does not guarantee
                correctness—please review all fields against the document.
            </div>

            {warnings.length > 0 ? (
                <div className="warnings-box" role="status">
                    <p className="warnings-box__title">Extraction Warnings</p>
                    <ul className="warnings-box__list">
                        {warnings.map((warning, index) => (
                            <li key={`${index}-${warning}`}>{warning}</li>
                        ))}
                    </ul>
                </div>
            ) : null}

            <div className="fields-list" aria-label="Structured tenancy contract fields">
                {STRUCTURED_FIELDS_CONFIG.map(({ key, label, dir, lang, format }) => {
                    const field = extracted_fields[key] || { value: null, confidence: 0 };
                    const displayValue = formatFieldValue(field.value, format);
                    const rawConfidence = Number(field.confidence);
                    const confidenceText = Number.isFinite(rawConfidence)
                        ? rawConfidence.toFixed(2)
                        : "0.00";
                    const tier = getConfidenceTier(field.value, rawConfidence);

                    return (
                        <div key={key} className="field-row">
                            <div className="field-row__header">
                                <span className="field-row__label">{label}</span>
                                <span
                                    className={`confidence-badge confidence-badge--${tier}`}
                                    title="AI-estimated review indicator (uncalibrated, unverified)"
                                >
                                    AI Est. {confidenceText}
                                </span>
                            </div>

                            {displayValue !== null ? (
                                <p
                                    className={`field-row__value ${
                                        dir === "rtl" ? "field-row__value--rtl" : ""
                                    }`}
                                    dir={dir}
                                    lang={lang}
                                >
                                    {displayValue}
                                </p>
                            ) : (
                                <p className="field-row__empty">Not present (null)</p>
                            )}
                        </div>
                    );
                })}
            </div>

            <div className="raw-text-sections" aria-label="Raw extracted document text">
                <div className="raw-text-panel">
                    <div className="raw-text-panel__header">
                        <h3 className="raw-text-panel__title">Raw Arabic Text</h3>
                        <span className="meta-pill">RTL · Original Output</span>
                    </div>
                    {extracted_fields.raw_arabic_text ? (
                        <pre className="raw-text-box raw-text-box--rtl" dir="rtl" lang="ar">
                            {extracted_fields.raw_arabic_text}
                        </pre>
                    ) : (
                        <p className="raw-text-empty">No Arabic text returned.</p>
                    )}
                </div>

                <div className="raw-text-panel">
                    <div className="raw-text-panel__header">
                        <h3 className="raw-text-panel__title">Raw English Text</h3>
                        <span className="meta-pill">LTR · Original Output</span>
                    </div>
                    {extracted_fields.raw_english_text ? (
                        <pre className="raw-text-box raw-text-box--ltr" dir="ltr" lang="en">
                            {extracted_fields.raw_english_text}
                        </pre>
                    ) : (
                        <p className="raw-text-empty">No English text returned.</p>
                    )}
                </div>
            </div>
        </section>
    );
}

export default ExtractionResults;
