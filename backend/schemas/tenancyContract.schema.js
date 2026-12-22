const { z } = require("zod");

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const STRUCTURED_FIELD_KEYS = Object.freeze([
    "contract_number",
    "landlord_name_en",
    "landlord_name_ar",
    "tenant_name_en",
    "tenant_name_ar",
    "property_address_en",
    "property_address_ar",
    "annual_rent_aed",
    "start_date",
    "end_date"
]);

function isValidCalendarIsoDate(value) {
    if (typeof value !== "string" || !ISO_DATE_REGEX.test(value)) {
        return false;
    }

    const [year, month, day] = value.split("-").map((part) => Number.parseInt(part, 10));
    const date = new Date(Date.UTC(year, month - 1, day));

    return (
        date.getUTCFullYear() === year &&
        date.getUTCMonth() === month - 1 &&
        date.getUTCDate() === day
    );
}

const confidenceSchema = z.number().finite().min(0).max(1);

function createFieldSchema(valueSchema) {
    return z
        .object({
            value: valueSchema.nullable(),
            confidence: confidenceSchema
        })
        .strict()
        .superRefine((field, ctx) => {
            if (field.value === null && field.confidence !== 0) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ["confidence"],
                    message: "Confidence must be 0.0 when value is null"
                });
            }
        });
}

const isoDateStringSchema = z.string().refine(isValidCalendarIsoDate, {
    message: "Date must be a valid calendar date in YYYY-MM-DD format"
});

const nullableStringFieldSchema = createFieldSchema(z.string());
const nullableNumberFieldSchema = createFieldSchema(z.number().finite().nonnegative());
const nullableIsoDateFieldSchema = createFieldSchema(isoDateStringSchema);

const extractedFieldsSchema = z
    .object({
        contract_number: nullableStringFieldSchema,
        landlord_name_en: nullableStringFieldSchema,
        landlord_name_ar: nullableStringFieldSchema,
        tenant_name_en: nullableStringFieldSchema,
        tenant_name_ar: nullableStringFieldSchema,
        property_address_en: nullableStringFieldSchema,
        property_address_ar: nullableStringFieldSchema,
        annual_rent_aed: nullableNumberFieldSchema,
        start_date: nullableIsoDateFieldSchema,
        end_date: nullableIsoDateFieldSchema,
        raw_arabic_text: z.string(),
        raw_english_text: z.string()
    })
    .strict();

const tenancyContractSchema = z
    .object({
        document_type: z.enum(["tenancy_contract", "unknown"]),
        processing_time_ms: z.number().int().nonnegative(),
        extracted_fields: extractedFieldsSchema,
        warnings: z.array(z.string())
    })
    .strict()
    .superRefine((payload, ctx) => {
        if (payload.document_type === "unknown") {
            for (const key of STRUCTURED_FIELD_KEYS) {
                const field = payload.extracted_fields[key];
                if (field.value !== null || field.confidence !== 0) {
                    ctx.addIssue({
                        code: z.ZodIssueCode.custom,
                        path: ["extracted_fields", key],
                        message:
                            "Unrelated documents must set all structured fields to null with 0.0 confidence"
                    });
                }
            }
        }
    });

function buildNullableFieldJsonSchema(valueType) {
    return {
        type: "object",
        properties: {
            value: {
                type: [valueType, "null"]
            },
            confidence: {
                type: "number",
                minimum: 0,
                maximum: 1
            }
        },
        required: ["value", "confidence"],
        additionalProperties: false
    };
}

// Standard JSON Schema passed to Gemini structured output (config.responseJsonSchema)
const GEMINI_EXTRACTION_RESPONSE_SCHEMA = {
    type: "object",
    properties: {
        document_type: {
            type: "string",
            enum: ["tenancy_contract", "unknown"]
        },
        extracted_fields: {
            type: "object",
            properties: {
                contract_number: buildNullableFieldJsonSchema("string"),
                landlord_name_en: buildNullableFieldJsonSchema("string"),
                landlord_name_ar: buildNullableFieldJsonSchema("string"),
                tenant_name_en: buildNullableFieldJsonSchema("string"),
                tenant_name_ar: buildNullableFieldJsonSchema("string"),
                property_address_en: buildNullableFieldJsonSchema("string"),
                property_address_ar: buildNullableFieldJsonSchema("string"),
                annual_rent_aed: buildNullableFieldJsonSchema("number"),
                start_date: buildNullableFieldJsonSchema("string"),
                end_date: buildNullableFieldJsonSchema("string"),
                raw_arabic_text: { type: "string" },
                raw_english_text: { type: "string" }
            },
            required: [
                ...STRUCTURED_FIELD_KEYS,
                "raw_arabic_text",
                "raw_english_text"
            ],
            additionalProperties: false
        },
        warnings: {
            type: "array",
            items: { type: "string" }
        }
    },
    required: ["document_type", "extracted_fields", "warnings"],
    additionalProperties: false
};

module.exports = {
    STRUCTURED_FIELD_KEYS,
    isValidCalendarIsoDate,
    extractedFieldsSchema,
    tenancyContractSchema,
    GEMINI_EXTRACTION_RESPONSE_SCHEMA
};
