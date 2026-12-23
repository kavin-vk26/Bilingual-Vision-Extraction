const MAX_LOG_MESSAGE_LENGTH = 300;

const SENSITIVE_ENV_KEYS = Object.freeze([
    "JWT_SECRET",
    "ENCRYPTION_KEY",
    "GEMINI_API_KEY",
    "AUTH_PASSWORD",
    "AUTH_SERVICE_PASSWORD"
]);

const JWT_REGEX = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const BEARER_REGEX = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const DATA_URI_REGEX = /data:[a-z0-9/+.-]+;base64,[A-Za-z0-9+/=]+/gi;
const HEX_SECRET_REGEX = /\b[0-9a-fA-F]{64,}\b/g;
const BASE64_BLOB_REGEX = /\b[A-Za-z0-9+/]{80,}={0,2}\b/g;
const SENSITIVE_KV_REGEX =
    /\b(api[_-]?key|token|secret|password|authorization|encryption[_-]?key)\s*[:=]\s*([^\s,;]+)/gi;
const CONTROL_CHAR_REGEX = /[\u0000-\u001f\u007f]+/g;

function redactConfiguredSecrets(text, envSource = process.env) {
    let sanitized = text;

    for (const key of SENSITIVE_ENV_KEYS) {
        const secretValue = envSource && envSource[key];
        if (typeof secretValue === "string") {
            const trimmed = secretValue.trim();
            if (trimmed.length >= 6 && sanitized.includes(trimmed)) {
                sanitized = sanitized.split(trimmed).join(`[REDACTED_${key}]`);
            }
        }
    }

    return sanitized;
}

function sanitizeLogMessage(input, options = {}) {
    const { envSource = process.env, maxLength = MAX_LOG_MESSAGE_LENGTH } = options;

    if (input === null || input === undefined) {
        return "";
    }

    let message = String(input);

    // 1. Prevent CRLF log injection and strip ASCII control characters
    message = message.replace(CONTROL_CHAR_REGEX, " ").trim();

    // 2. Redact any literal configured secrets if they somehow appear
    message = redactConfiguredSecrets(message, envSource);

    // 3. Redact structured token/key/payload patterns
    message = message
        .replace(DATA_URI_REGEX, "[REDACTED_DATA_URI]")
        .replace(BEARER_REGEX, "Bearer [REDACTED_TOKEN]")
        .replace(JWT_REGEX, "[REDACTED_JWT]")
        .replace(SENSITIVE_KV_REGEX, "$1=[REDACTED]")
        .replace(HEX_SECRET_REGEX, "[REDACTED_HEX_SECRET]")
        .replace(BASE64_BLOB_REGEX, "[REDACTED_BASE64]");

    // 4. Cap length so large document text or payloads cannot spill into server logs
    if (message.length > maxLength) {
        message = `${message.slice(0, maxLength)}...[TRUNCATED]`;
    }

    return message;
}

module.exports = {
    MAX_LOG_MESSAGE_LENGTH,
    sanitizeLogMessage
};
