import { DEFAULT_API_BASE_URL, getApiBaseUrl } from "./uploadApi.js";

export const AUTH_TOKEN_ENDPOINT_PATH = "/api/v1/auth/token";

export async function requestAccessToken({ username, password }, options = {}) {
    const trimmedUsername = String(username || "").trim();
    const rawPassword = String(password || "");

    if (!trimmedUsername || !rawPassword) {
        const err = new Error("Please enter both username and password.");
        err.status = 400;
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
    const endpoint = `${normalizedBaseUrl}${AUTH_TOKEN_ENDPOINT_PATH}`;

    let response;
    try {
        response = await fetchImpl(endpoint, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                username: trimmedUsername,
                password: rawPassword
            }),
            signal
        });
    } catch (err) {
        if (err?.name === "AbortError") {
            throw err;
        }
        const networkError = new Error(
            "Unable to reach the authentication server. Make sure the backend server is running and try again."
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

    if (!response.ok || !payload?.success || !payload?.token) {
        const message =
            response.status === 429
                ? payload?.message ||
                  "Too many sign-in attempts (429). Please wait a moment and try again."
                : payload?.message ||
                  `Sign-in failed with HTTP status ${response.status}.`;
        const apiError = new Error(message);
        apiError.status = response.status;
        throw apiError;
    }

    return {
        token: payload.token,
        tokenType: payload.tokenType || "Bearer",
        expiresIn: payload.expiresIn || "",
        expiresAt: payload.expiresAt || null,
        role: payload.role || "reviewer",
        scopes: Array.isArray(payload.scopes) ? payload.scopes : [],
        username: trimmedUsername
    };
}
