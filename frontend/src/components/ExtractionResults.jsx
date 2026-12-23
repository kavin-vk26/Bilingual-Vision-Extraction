import {
    FIELD_SECTIONS,
    STRUCTURED_FIELDS_CONFIG,
    formatOriginalReferenceValue,
    getModifiedFieldKeys,
    isFieldModified,
    validateEditedField
} from "../utils/reviewFields.js";

function getConfidenceTier(originalValue, confidence) {
    if (originalValue === null || originalValue === undefined) {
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

function ExtractionResults({
    result,
    editedFields,
    onFieldChange,
    onResetField,
    onResetAll
}) {
    if (!result || !result.extracted_fields || !editedFields) {
        return null;
    }

    const { document_type, processing_time_ms, extracted_fields, warnings = [] } = result;
    const latencySeconds = (Number(processing_time_ms || 0) / 1000).toFixed(2);
    const isUnknown = document_type === "unknown";
    const modifiedKeys = getModifiedFieldKeys(editedFields, result);
    const modifiedCount = modifiedKeys.length;

    return (
        <section className="results-card" aria-labelledby="results-heading">
            <div className="results-card__header">
                <div className="results-card__title-row">
                    <div>
                        <h2 id="results-heading" className="results-card__title">
                            Extracted Contract Data
                        </h2>
                        <p className="results-card__subtitle">
                            Extraction time: <strong>{latencySeconds}s</strong> ({processing_time_ms}{" "}
                            ms)
                        </p>
                    </div>
                    <span
                        className={`status-pill ${
                            isUnknown ? "status-pill--loading" : "status-pill--uploaded"
                        }`}
                    >
                        {isUnknown ? "⚠ Unrelated Document (unknown)" : "✓ Tenancy Contract"}
                    </span>
                </div>

                <div className="review-toolbar" role="status" aria-live="polite">
                    <span className="review-toolbar__status">
                        {modifiedCount === 0
                            ? "All fields match original AI extraction (0 manual edits)"
                            : `${modifiedCount} ${
                                  modifiedCount === 1 ? "field" : "fields"
                              } manually edited`}
                    </span>
                    <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={onResetAll}
                        disabled={modifiedCount === 0}
                    >
                        Reset All
                    </button>
                </div>
            </div>

            <div className="confidence-notice" role="note">
                <strong>AI-Estimated Review Indicators:</strong> Confidence scores are displayed
                directly from the AI model without modification and are{" "}
                <strong>not</strong> statistically calibrated probabilities. A score of{" "}
                <code>1.00</code> is not independently verified. Manually editing a field does not
                change its original AI confidence score and does not mark it as AI-verified.
            </div>

            {warnings.length > 0 ? (
                <div className="warnings-box" role="status">
                    <p className="warnings-box__title">⚠ Extraction Warnings</p>
                    <ul className="warnings-box__list">
                        {warnings.map((warning, index) => (
                            <li key={`${index}-${warning}`}>{warning}</li>
                        ))}
                    </ul>
                </div>
            ) : null}

            <div className="field-groups" aria-label="Editable tenancy contract fields">
                {FIELD_SECTIONS.map((section) => {
                    const sectionFields = STRUCTURED_FIELDS_CONFIG.filter(
                        (item) => item.section === section.id
                    );

                    return (
                        <fieldset key={section.id} className="field-group">
                            <legend className="field-group__legend">
                                <span>{section.title}</span>
                                <span
                                    className="field-group__legend-ar"
                                    dir="rtl"
                                    lang="ar"
                                >
                                    {section.arabicTitle}
                                </span>
                            </legend>

                            <div className="fields-list">
                                {sectionFields.map(
                                    ({
                                        key,
                                        label,
                                        arabicLabel,
                                        dir,
                                        lang,
                                        inputType,
                                        multiline,
                                        maxLength,
                                        placeholder
                                    }) => {
                                        const originalField = extracted_fields[key] || {
                                            value: null,
                                            confidence: 0
                                        };
                                        const originalValue = originalField.value ?? null;
                                        const rawConfidence = Number(originalField.confidence);
                                        const confidenceText = Number.isFinite(rawConfidence)
                                            ? rawConfidence.toFixed(2)
                                            : "0.00";
                                        const tier = getConfidenceTier(
                                            originalValue,
                                            rawConfidence
                                        );

                                        const currentInputValue = editedFields[key] ?? "";
                                        const validation = validateEditedField(
                                            key,
                                            currentInputValue
                                        );
                                        const modified = isFieldModified(
                                            key,
                                            currentInputValue,
                                            originalValue
                                        );
                                        const inputId = `extract-field-${key}`;
                                        const errorId = `extract-error-${key}`;
                                        const sharedControlProps = {
                                            id: inputId,
                                            value: currentInputValue,
                                            dir,
                                            lang,
                                            placeholder,
                                            "aria-invalid": !validation.valid,
                                            "aria-describedby": !validation.valid
                                                ? errorId
                                                : undefined,
                                            className: [
                                                "field-input",
                                                multiline ? "field-textarea" : "",
                                                dir === "rtl" ? "field-input--rtl" : "",
                                                !validation.valid ? "field-input--invalid" : ""
                                            ]
                                                .filter(Boolean)
                                                .join(" "),
                                            onChange: (event) =>
                                                onFieldChange(key, event.target.value)
                                        };

                                        return (
                                            <div
                                                key={key}
                                                className={`field-row ${
                                                    modified ? "field-row--modified" : ""
                                                } ${
                                                    !validation.valid ? "field-row--invalid" : ""
                                                }`}
                                            >
                                                <div className="field-row__header">
                                                    <label
                                                        htmlFor={inputId}
                                                        className="field-row__label"
                                                    >
                                                        <span>{label}</span>
                                                        {arabicLabel ? (
                                                            <span
                                                                className="field-row__label-ar"
                                                                dir="rtl"
                                                                lang="ar"
                                                            >
                                                                {arabicLabel}
                                                            </span>
                                                        ) : null}
                                                    </label>

                                                    <div className="field-row__badges">
                                                        {modified ? (
                                                            <span className="edit-pill edit-pill--modified">
                                                                <span aria-hidden="true">✎</span>{" "}
                                                                Manually Edited
                                                            </span>
                                                        ) : originalValue === null ? (
                                                            <span className="edit-pill edit-pill--empty">
                                                                <span aria-hidden="true">○</span>{" "}
                                                                Missing (null)
                                                            </span>
                                                        ) : (
                                                            <span className="edit-pill edit-pill--ai">
                                                                <span aria-hidden="true">●</span>{" "}
                                                                AI Extracted
                                                            </span>
                                                        )}

                                                        <span
                                                            className={`confidence-badge confidence-badge--${tier}`}
                                                            title="Original AI-estimated review indicator (uncalibrated, unchanged by manual edits)"
                                                        >
                                                            AI Est. {confidenceText}
                                                        </span>
                                                    </div>
                                                </div>

                                                <div className="field-row__control">
                                                    {multiline ? (
                                                        <textarea
                                                            {...sharedControlProps}
                                                            rows={2}
                                                        />
                                                    ) : (
                                                        <input
                                                            {...sharedControlProps}
                                                            type={inputType}
                                                            maxLength={maxLength}
                                                            min={
                                                                inputType === "number"
                                                                    ? "0"
                                                                    : undefined
                                                            }
                                                            step={
                                                                inputType === "number"
                                                                    ? "any"
                                                                    : undefined
                                                            }
                                                        />
                                                    )}

                                                    {modified ? (
                                                        <button
                                                            type="button"
                                                            className="btn btn-secondary btn-xs"
                                                            onClick={() => onResetField(key)}
                                                            aria-label={`Reset ${label} to original AI value`}
                                                        >
                                                            Reset
                                                        </button>
                                                    ) : null}
                                                </div>

                                                {!validation.valid ? (
                                                    <p
                                                        id={errorId}
                                                        className="field-row__error"
                                                        role="alert"
                                                    >
                                                        {validation.error}
                                                    </p>
                                                ) : null}

                                                {modified ? (
                                                    <p className="field-row__original">
                                                        <span>Original AI value: </span>
                                                        <span
                                                            dir={dir}
                                                            lang={lang}
                                                            className="field-row__original-val"
                                                        >
                                                            {formatOriginalReferenceValue(
                                                                key,
                                                                originalValue
                                                            )}
                                                        </span>
                                                    </p>
                                                ) : null}
                                            </div>
                                        );
                                    }
                                )}
                            </div>
                        </fieldset>
                    );
                })}
            </div>

            <div className="raw-text-sections" aria-label="Raw extracted document text">
                <div className="raw-text-panel">
                    <div className="raw-text-panel__header">
                        <h3 className="raw-text-panel__title">
                            Raw Arabic Text{" "}
                            <span className="field-row__label-ar" dir="rtl" lang="ar">
                                النص العربي المستخرج
                            </span>
                        </h3>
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
