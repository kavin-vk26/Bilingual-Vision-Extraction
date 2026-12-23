import {
    STRUCTURED_FIELDS_CONFIG,
    isFieldModified,
    validateEditedField
} from "./reviewFields.js";

const UTF8_BOM = "\uFEFF";
const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;
const CSV_HEADERS = Object.freeze([
    "field_key",
    "field_label",
    "value",
    "confidence",
    "review_status"
]);

function pad2(num) {
    return String(num).padStart(2, "0");
}

export function buildExportFilename(extension, now = new Date()) {
    const ext = String(extension || "").replace(/^\.+/, "").toLowerCase();
    const year = now.getFullYear();
    const month = pad2(now.getMonth() + 1);
    const day = pad2(now.getDate());
    const hours = pad2(now.getHours());
    const minutes = pad2(now.getMinutes());
    const seconds = pad2(now.getSeconds());

    return `tenancy-extraction-${year}-${month}-${day}-${hours}${minutes}${seconds}.${ext}`;
}

export function validateEditedFieldsForExport(editedFields) {
    if (!editedFields || typeof editedFields !== "object") {
        return {
            valid: false,
            errors: [{ key: "general", label: "Fields", error: "Edited field state is unavailable." }],
            parsedValues: {}
        };
    }

    const errors = [];
    const parsedValues = {};

    for (const { key, label } of STRUCTURED_FIELDS_CONFIG) {
        const result = validateEditedField(key, editedFields[key] ?? "");
        if (!result.valid) {
            errors.push({ key, label, error: result.error });
        } else {
            parsedValues[key] = result.value;
        }
    }

    return {
        valid: errors.length === 0,
        errors,
        parsedValues
    };
}

function assertExportableState(originalResult, editedFields) {
    if (!originalResult || !originalResult.extracted_fields) {
        throw new Error("No extraction result is available to export.");
    }
    if (!editedFields || typeof editedFields !== "object") {
        throw new Error("Editable field state is unavailable for export.");
    }

    const validation = validateEditedFieldsForExport(editedFields);
    if (!validation.valid) {
        const details = validation.errors
            .map((item) => `${item.label} (${item.error})`)
            .join("; ");
        const err = new Error(`Please fix invalid fields before exporting: ${details}`);
        err.validationErrors = validation.errors;
        throw err;
    }

    return validation.parsedValues;
}

export function buildExportJsonObject(originalResult, editedFields) {
    const parsedValues = assertExportableState(originalResult, editedFields);
    const sourceFields = originalResult.extracted_fields;

    const extractedFields = {};
    for (const { key } of STRUCTURED_FIELDS_CONFIG) {
        const originalConfidence = sourceFields[key]?.confidence ?? 0;
        extractedFields[key] = {
            value: parsedValues[key],
            confidence: originalConfidence
        };
    }

    extractedFields.raw_arabic_text =
        typeof sourceFields.raw_arabic_text === "string" ? sourceFields.raw_arabic_text : "";
    extractedFields.raw_english_text =
        typeof sourceFields.raw_english_text === "string" ? sourceFields.raw_english_text : "";

    return {
        document_type: originalResult.document_type,
        processing_time_ms: originalResult.processing_time_ms,
        extracted_fields: extractedFields,
        warnings: Array.isArray(originalResult.warnings) ? [...originalResult.warnings] : []
    };
}

export function serializeExportJson(originalResult, editedFields) {
    const exportObj = buildExportJsonObject(originalResult, editedFields);
    return JSON.stringify(exportObj, null, 2);
}

export function getFieldReviewStatus(key, rawInput, originalValue) {
    if (isFieldModified(key, rawInput, originalValue)) {
        return "Manually Edited";
    }
    if (originalValue === null || originalValue === undefined) {
        return "Missing";
    }
    return "AI Extracted";
}

export function escapeCsvCell(rawValue, { neutralizeFormula = false } = {}) {
    if (rawValue === null || rawValue === undefined) {
        return "";
    }

    let text = String(rawValue);

    // Apply spreadsheet formula-injection protection strictly to untrusted text cells
    if (neutralizeFormula && typeof rawValue === "string" && FORMULA_PREFIX_REGEX.test(text)) {
        text = `'${text}`;
    }

    if (/[",\r\n]/.test(text)) {
        return `"${text.replace(/"/g, '""')}"`;
    }

    return text;
}

export function buildExportCsv(originalResult, editedFields) {
    const parsedValues = assertExportableState(originalResult, editedFields);
    const sourceFields = originalResult.extracted_fields;

    const rows = [CSV_HEADERS.join(",")];

    for (const { key, label } of STRUCTURED_FIELDS_CONFIG) {
        const originalField = sourceFields[key] || { value: null, confidence: 0 };
        const originalValue = originalField.value ?? null;
        const originalConfidence = originalField.confidence ?? 0;
        const latestValue = parsedValues[key];
        const reviewStatus = getFieldReviewStatus(key, editedFields[key] ?? "", originalValue);
        const isNumericField = key === "annual_rent_aed";

        const row = [
            escapeCsvCell(key),
            escapeCsvCell(label),
            escapeCsvCell(latestValue, { neutralizeFormula: !isNumericField }),
            escapeCsvCell(originalConfidence),
            escapeCsvCell(reviewStatus)
        ];

        rows.push(row.join(","));
    }

    return `${UTF8_BOM}${rows.join("\r\n")}\r\n`;
}

export function triggerBrowserDownload({
    content,
    mimeType,
    filename,
    revokeDelayMs = 1000
}) {
    if (typeof document === "undefined" || typeof URL === "undefined") {
        throw new Error("File download is only supported in a browser environment.");
    }

    const blob = new Blob([content], { type: mimeType });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.style.display = "none";

    document.body.appendChild(anchor);
    try {
        anchor.click();
    } finally {
        document.body.removeChild(anchor);
        // Defer revocation so the browser has time to start reading the blob download
        setTimeout(() => {
            URL.revokeObjectURL(objectUrl);
        }, revokeDelayMs);
    }

    return filename;
}

export function exportExtractionAsJson(originalResult, editedFields, now = new Date()) {
    const content = serializeExportJson(originalResult, editedFields);
    const filename = buildExportFilename("json", now);
    triggerBrowserDownload({
        content,
        mimeType: "application/json;charset=utf-8",
        filename
    });
    return filename;
}

export function exportExtractionAsCsv(originalResult, editedFields, now = new Date()) {
    const content = buildExportCsv(originalResult, editedFields);
    const filename = buildExportFilename("csv", now);
    triggerBrowserDownload({
        content,
        mimeType: "text/csv;charset=utf-8",
        filename
    });
    return filename;
}
