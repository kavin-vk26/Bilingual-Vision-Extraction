const { performance } = require("perf_hooks");
const { analyzeDocumentWithGemini } = require("./gemini.service");
const { TENANCY_EXTRACTION_PROMPT } = require("../prompts/tenancyExtraction.prompt");
const {
    STRUCTURED_FIELD_KEYS,
    isValidCalendarIsoDate,
    tenancyContractSchema,
    GEMINI_EXTRACTION_RESPONSE_SCHEMA
} = require("../schemas/tenancyContract.schema");

function createExtractionError(message, status = 502, code = "EXTRACTION_INVALID_RESPONSE") {
    const err = new Error(message);
    err.status = status;
    err.code = code;
    err.isGeminiError = true;
    return err;
}

function parseStrictJson(rawText) {
    if (typeof rawText !== "string") {
        throw createExtractionError(
            "AI service returned a malformed extraction response.",
            502,
            "EXTRACTION_INVALID_JSON"
        );
    }

    const trimmed = rawText.trim();
    if (!trimmed || trimmed.startsWith("```")) {
        throw createExtractionError(
            "AI service returned non-JSON or Markdown-wrapped output.",
            502,
            "EXTRACTION_INVALID_JSON"
        );
    }

    try {
        const parsed = JSON.parse(trimmed);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            throw new Error("Root JSON value must be an object");
        }
        return parsed;
    } catch {
        throw createExtractionError(
            "AI service returned malformed JSON that could not be parsed.",
            502,
            "EXTRACTION_INVALID_JSON"
        );
    }
}

function normalizeCandidatePayload(parsed, processingTimeMs) {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return parsed;
    }

    const rawFields = parsed.extracted_fields;
    if (!rawFields || typeof rawFields !== "object" || Array.isArray(rawFields)) {
        return {
            ...parsed,
            processing_time_ms: processingTimeMs
        };
    }

    const normalizedFields = { ...rawFields };
    const warnings = Array.isArray(parsed.warnings)
        ? parsed.warnings
              .filter((item) => typeof item === "string")
              .map((item) => item.trim())
              .filter(Boolean)
        : parsed.warnings;

    const isUnknownDocument = parsed.document_type === "unknown";

    for (const key of STRUCTURED_FIELD_KEYS) {
        const field = normalizedFields[key];
        if (!field || typeof field !== "object" || Array.isArray(field)) {
            continue;
        }

        if (isUnknownDocument) {
            normalizedFields[key] = { value: null, confidence: 0.0 };
            continue;
        }

        let value = field.value;
        let confidence = field.confidence;

        // Normalize blank strings returned by the model for missing string/date fields to null
        if (typeof value === "string") {
            const trimmedVal = value.trim();
            value = trimmedVal.length > 0 ? trimmedVal : null;
        }

        // Enforce invariant: missing/null values must always have 0.0 confidence
        if (value === null) {
            confidence = 0.0;
        }

        normalizedFields[key] = {
            ...field,
            value,
            confidence
        };
    }

    if (typeof normalizedFields.raw_arabic_text === "string") {
        normalizedFields.raw_arabic_text = normalizedFields.raw_arabic_text.trim();
    }

    if (typeof normalizedFields.raw_english_text === "string") {
        normalizedFields.raw_english_text = normalizedFields.raw_english_text.trim();
    }

    if (Array.isArray(warnings)) {
        if (isUnknownDocument && warnings.length === 0) {
            warnings.push(
                "Document does not appear to be a tenancy contract; structured tenancy fields were left null."
            );
        }

        const startDate = normalizedFields.start_date?.value;
        const endDate = normalizedFields.end_date?.value;
        if (
            isValidCalendarIsoDate(startDate) &&
            isValidCalendarIsoDate(endDate) &&
            endDate < startDate
        ) {
            warnings.push(
                "Extracted end_date is earlier than start_date; manual verification is recommended."
            );
        }
    }

    return {
        ...parsed,
        processing_time_ms: processingTimeMs,
        extracted_fields: normalizedFields,
        warnings
    };
}

async function extractTenancyContract({
    buffer,
    mimeType,
    startTime = performance.now(),
    model,
    timeoutMs,
    analyzeDocument = analyzeDocumentWithGemini
}) {
    const geminiResult = await analyzeDocument({
        buffer,
        mimeType,
        prompt: TENANCY_EXTRACTION_PROMPT,
        model,
        timeoutMs,
        config: {
            temperature: 0,
            responseMimeType: "application/json",
            responseJsonSchema: GEMINI_EXTRACTION_RESPONSE_SCHEMA
        }
    });

    const parsed = parseStrictJson(geminiResult.text);
    const processingTimeMs = Math.max(1, Math.round(performance.now() - startTime));
    const candidate = normalizeCandidatePayload(parsed, processingTimeMs);

    const validation = tenancyContractSchema.safeParse(candidate);
    if (!validation.success) {
        throw createExtractionError(
            "AI service returned extraction data that failed schema validation.",
            502,
            "EXTRACTION_SCHEMA_INVALID"
        );
    }

    return validation.data;
}

module.exports = {
    parseStrictJson,
    normalizeCandidatePayload,
    extractTenancyContract
};
