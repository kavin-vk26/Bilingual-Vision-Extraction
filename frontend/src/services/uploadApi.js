export const DEFAULT_API_BASE_URL = "http://localhost:5000";
export const UPLOAD_ENDPOINT_PATH = "/api/v1/upload";
export const UPLOAD_FIELD_NAME = "document";

export function getApiBaseUrl() {
    const configured =
        typeof import.meta !== "undefined" && import.meta.env
            ? import.meta.env.VITE_API_BASE_URL
            : "";
    const rawUrl = String(configured || DEFAULT_API_BASE_URL).trim();
    return rawUrl.replace(/\/+$/, "");
}

export async function uploadDocument(file, options = {}) {
    if (!file) {
        throw new Error("No document selected for upload.");
    }

    const {
        baseUrl = getApiBaseUrl(),
        fetchImpl = globalThis.fetch,
        token,
        signal
    } = options;

    const normalizedBaseUrl = String(baseUrl || DEFAULT_API_BASE_URL)
        .trim()
        .replace(/\/+$/, "");
    const endpoint = `${normalizedBaseUrl}${UPLOAD_ENDPOINT_PATH}`;

    const formData = new FormData();
    formData.append(UPLOAD_FIELD_NAME, file);

    // Do NOT set Content-Type manually so the browser generates the multipart boundary
    const fetchOptions = {
        method: "POST",
        body: formData,
        signal
    };

    if (typeof token === "string" && token.trim()) {
        fetchOptions.headers = {
            Authorization: `Bearer ${token.trim()}`
        };
    }

    let response;
    try {
        response = await fetchImpl(endpoint, fetchOptions);
    } catch (err) {
        if (err?.name === "AbortError") {
            throw err;
        }
        const networkError = new Error(
            "Unable to reach the upload server. Make sure the backend server is running and try again."
        );
        networkError.isNetworkError = true;
        throw networkError;
    }

    let payload = null;
    try {
        payload = await response.json();
    } catch {
        payload = null;
    }

    if (!response.ok || !payload?.success) {
        const apiError = new Error(
            payload?.message || `Upload failed with HTTP status ${response.status}.`
        );
        apiError.status = response.status;
        throw apiError;
    }

    return payload;
}
