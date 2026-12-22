import {
    DEFAULT_API_BASE_URL,
    UPLOAD_FIELD_NAME,
    getApiBaseUrl
} from "./uploadApi.js";

export const EXTRACT_ENDPOINT_PATH = "/api/v1/extract";

export function mapExtractionHttpError(status, backendMessage) {
    const cleanBackendMessage =
        typeof backendMessage === "string" ? backendMessage.trim() : "";

    switch (status) {
        case 503:
            return {
                message:
                    "The AI extraction service is temporarily unavailable (503). Your selected document is preserved — please click Retry.",
                retryable: true
            };
        case 429:
            return {
                message:
                    "AI rate limit or quota exceeded (429). Please wait a moment and click Retry.",
                retryable: true
            };
        case 502:
            return {
                message:
                    cleanBackendMessage ||
                    "The AI service returned an unexpected upstream error (502). Your document is preserved — click Retry to try again.",
                retryable: true
            };
        case 504:
            return {
                message:
                    "Document extraction timed out (504). Your selected document is preserved — click Retry to try again.",
                retryable: true
            };
        default:
            if (status >= 500) {
                return {
                    message:
                        cleanBackendMessage ||
                        `Server error (${status}) during extraction. Your document is preserved — click Retry to try again.`,
                    retryable: true
                };
            }
            return {
                message:
                    cleanBackendMessage ||
                    `Document extraction failed with HTTP status ${status}.`,
                retryable: false
            };
    }
}

export async function extractContractDocument(file, options = {}) {
    if (!file) {
        const err = new Error("No document selected for extraction.");
        err.retryable = false;
        throw err;
    }

    const {
        baseUrl = getApiBaseUrl(),
        fetchImpl = globalThis.fetch,
        signal
    } = options;

    const normalizedBaseUrl = String(baseUrl || DEFAULT_API_BASE_URL)
        .trim()
        .replace(/\/+$/, "");
    const endpoint = `${normalizedBaseUrl}${EXTRACT_ENDPOINT_PATH}`;

    const formData = new FormData();
    formData.append(UPLOAD_FIELD_NAME, file);

    let response;
    try {
        // Single request only (no automatic retries); omit Content-Type so browser sets boundary
        response = await fetchImpl(endpoint, {
            method: "POST",
            body: formData,
            signal
        });
    } catch (err) {
        if (err?.name === "AbortError") {
            throw err;
        }
        const networkError = new Error(
            "Unable to reach the extraction server. Your selected document is preserved — check that the backend is running and click Retry."
        );
        networkError.isNetworkError = true;
        networkError.retryable = true;
        throw networkError;
    }

    let payload = null;
    try {
        payload = await response.json();
    } catch {
        payload = null;
    }

    if (!response.ok) {
        const mapped = mapExtractionHttpError(response.status, payload?.message);
        const apiError = new Error(mapped.message);
        apiError.status = response.status;
        apiError.retryable = mapped.retryable;
        throw apiError;
    }

    if (!payload || typeof payload !== "object" || !payload.extracted_fields) {
        const invalidError = new Error(
            "The server returned an unexpected extraction response. Your document is preserved — click Retry to try again."
        );
        invalidError.status = 502;
        invalidError.retryable = true;
        throw invalidError;
    }

    // Preserve backend response verbatim (never alter confidence scores or raw text)
    return payload;
}
