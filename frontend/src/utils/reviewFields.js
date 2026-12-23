const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const NON_NEGATIVE_NUMBER_REGEX = /^\d+(\.\d+)?$/;

export const FIELD_SECTIONS = Object.freeze([
    {
        id: "parties",
        title: "Contract & Parties",
        arabicTitle: "العقد والأطراف"
    },
    {
        id: "property",
        title: "Property Address",
        arabicTitle: "عنوان العقار"
    },
    {
        id: "financial",
        title: "Financials & Lease Term",
        arabicTitle: "الإيجار ومدة العقد"
    }
]);

export const STRUCTURED_FIELDS_CONFIG = Object.freeze([
    {
        key: "contract_number",
        section: "parties",
        label: "Contract Number",
        arabicLabel: null,
        dir: "ltr",
        lang: "en",
        inputType: "text",
        multiline: false,
        placeholder: "e.g. AJM-2026-004821"
    },
    {
        key: "landlord_name_en",
        section: "parties",
        label: "Landlord Name (English)",
        arabicLabel: null,
        dir: "ltr",
        lang: "en",
        inputType: "text",
        multiline: false,
        placeholder: "Enter landlord English name"
    },
    {
        key: "landlord_name_ar",
        section: "parties",
        label: "Landlord Name (Arabic)",
        arabicLabel: "اسم المؤجر",
        dir: "rtl",
        lang: "ar",
        inputType: "text",
        multiline: false,
        placeholder: "أدخل اسم المؤجر بالعربية"
    },
    {
        key: "tenant_name_en",
        section: "parties",
        label: "Tenant Name (English)",
        arabicLabel: null,
        dir: "ltr",
        lang: "en",
        inputType: "text",
        multiline: false,
        placeholder: "Enter tenant English name"
    },
    {
        key: "tenant_name_ar",
        section: "parties",
        label: "Tenant Name (Arabic)",
        arabicLabel: "اسم المستأجر",
        dir: "rtl",
        lang: "ar",
        inputType: "text",
        multiline: false,
        placeholder: "أدخل اسم المستأجر بالعربية"
    },
    {
        key: "property_address_en",
        section: "property",
        label: "Property Address (English)",
        arabicLabel: null,
        dir: "ltr",
        lang: "en",
        inputType: "text",
        multiline: true,
        placeholder: "Enter English property address"
    },
    {
        key: "property_address_ar",
        section: "property",
        label: "Property Address (Arabic)",
        arabicLabel: "عنوان العقار",
        dir: "rtl",
        lang: "ar",
        inputType: "text",
        multiline: true,
        placeholder: "أدخل عنوان العقار بالعربية"
    },
    {
        key: "annual_rent_aed",
        section: "financial",
        label: "Annual Rent (AED)",
        arabicLabel: null,
        dir: "ltr",
        lang: "en",
        inputType: "number",
        multiline: false,
        placeholder: "e.g. 38000"
    },
    {
        key: "start_date",
        section: "financial",
        label: "Lease Start Date (YYYY-MM-DD)",
        arabicLabel: null,
        dir: "ltr",
        lang: "en",
        inputType: "text",
        multiline: false,
        maxLength: 10,
        placeholder: "YYYY-MM-DD"
    },
    {
        key: "end_date",
        section: "financial",
        label: "Lease End Date (YYYY-MM-DD)",
        arabicLabel: null,
        dir: "ltr",
        lang: "en",
        inputType: "text",
        multiline: false,
        maxLength: 10,
        placeholder: "YYYY-MM-DD"
    }
]);

export function isValidIsoDateString(value) {
    if (typeof value !== "string" || !ISO_DATE_REGEX.test(value)) {
        return false;
    }

    const [year, month, day] = value.split("-").map((part) => Number.parseInt(part, 10));
    // Strictly UTC round-trip so local timezone offsets never shift calendar dates
    const utcDate = new Date(Date.UTC(year, month - 1, day));

    return (
        utcDate.getUTCFullYear() === year &&
        utcDate.getUTCMonth() === month - 1 &&
        utcDate.getUTCDate() === day
    );
}

export function fieldValueToInputString(value) {
    if (value === null || value === undefined) {
        return "";
    }
    return String(value);
}

export function createEditableFieldsFromResult(result) {
    const editable = {};
    const fields = result?.extracted_fields || {};

    for (const { key } of STRUCTURED_FIELDS_CONFIG) {
        const originalValue = fields[key]?.value ?? null;
        editable[key] = fieldValueToInputString(originalValue);
    }

    return editable;
}

export function validateEditedField(key, rawInput) {
    const str = String(rawInput ?? "");
    const trimmed = str.trim();

    if (trimmed === "") {
        return { valid: true, value: null, error: "" };
    }

    if (key === "annual_rent_aed") {
        if (!NON_NEGATIVE_NUMBER_REGEX.test(trimmed)) {
            return {
                valid: false,
                value: null,
                error: "Annual rent must be a valid non-negative number (or leave empty for null)."
            };
        }
        const numericValue = Number(trimmed);
        if (!Number.isFinite(numericValue) || numericValue < 0) {
            return {
                valid: false,
                value: null,
                error: "Annual rent must be a valid non-negative number (or leave empty for null)."
            };
        }
        return { valid: true, value: numericValue, error: "" };
    }

    if (key === "start_date" || key === "end_date") {
        if (!isValidIsoDateString(trimmed)) {
            return {
                valid: false,
                value: null,
                error: "Date must be a valid calendar date in YYYY-MM-DD format (or leave empty for null)."
            };
        }
        return { valid: true, value: trimmed, error: "" };
    }

    // Preserve exact Arabic/English characters without mutating script
    return { valid: true, value: trimmed, error: "" };
}

export function isFieldModified(key, rawInput, originalValue) {
    const parsed = validateEditedField(key, rawInput);
    if (!parsed.valid) {
        return true;
    }

    const normalizedOriginal =
        originalValue === undefined || originalValue === ""
            ? null
            : typeof originalValue === "string"
                ? originalValue.trim() || null
                : originalValue;

    return parsed.value !== normalizedOriginal;
}

export function getModifiedFieldKeys(editedFields, originalResult) {
    if (!editedFields || !originalResult?.extracted_fields) {
        return [];
    }

    const modified = [];
    for (const { key } of STRUCTURED_FIELDS_CONFIG) {
        const originalValue = originalResult.extracted_fields[key]?.value ?? null;
        if (isFieldModified(key, editedFields[key], originalValue)) {
            modified.push(key);
        }
    }

    return modified;
}

export function updateSingleField(editedFields, key, nextRawValue) {
    return {
        ...editedFields,
        [key]: String(nextRawValue ?? "")
    };
}

export function resetSingleField(editedFields, key, originalResult) {
    const originalValue = originalResult?.extracted_fields?.[key]?.value ?? null;
    return {
        ...editedFields,
        [key]: fieldValueToInputString(originalValue)
    };
}

export function resetAllFields(originalResult) {
    return createEditableFieldsFromResult(originalResult);
}

export function formatOriginalReferenceValue(key, originalValue) {
    if (originalValue === null || originalValue === undefined) {
        return "null (not present)";
    }
    if (key === "annual_rent_aed" && typeof originalValue === "number") {
        return `AED ${originalValue.toLocaleString("en-US")}`;
    }
    return String(originalValue);
}
