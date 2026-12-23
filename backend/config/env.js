const path = require("path");
require("dotenv").config();

const PROJECT_ROOT = path.resolve(__dirname, "..", "..");

const ALLOWED_TRUST_PROXY_KEYWORDS = new Set([
    "loopback",
    "linklocal",
    "uniquelocal"
]);

const PLACEHOLDER_PATTERNS = [
    /^replace_with/i,
    /^your_/i,
    /^changeme/i,
    /^placeholder/i,
    /^example/i,
    /^default/i,
    /^secret$/i,
    /^password/i,
    /^jwt_secret/i,
    /^encryption_key/i,
    /^123456/,
    /^qwerty/i
];

function parsePort(value, fallback = 5000) {
    const parsed = Number.parseInt(value, 10);
    return Number.isInteger(parsed) && parsed > 0 && parsed <= 65535
        ? parsed
        : fallback;
}

function parsePositiveNumber(value, fallback) {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parsePositiveInt(value, fallback) {
    const parsed = Number.parseInt(value, 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function parseTrustProxy(value) {
    if (value === undefined || value === null) {
        return false;
    }

    const normalized = String(value).trim().toLowerCase();
    if (!normalized || normalized === "0" || normalized === "false") {
        return false;
    }

    if (ALLOWED_TRUST_PROXY_KEYWORDS.has(normalized)) {
        return normalized;
    }

    if (/^\d+$/.test(normalized)) {
        const hops = Number.parseInt(normalized, 10);
        if (hops >= 1 && hops <= 5) {
            return hops;
        }
    }

    // Refuse unsafe values like "true" (trusts arbitrary X-Forwarded-For chains)
    return false;
}

function parseAllowedOrigins(value) {
    if (!value || !value.trim()) {
        return [
            "http://localhost:5000",
            "http://127.0.0.1:5000",
            "http://localhost:5173",
            "http://127.0.0.1:5173"
        ];
    }

    return value
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean);
}

function isPlaceholderSecret(value) {
    const trimmed = String(value || "").trim();
    if (!trimmed) {
        return true;
    }
    return PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(trimmed));
}

function calculateShannonEntropyBits(str) {
    if (!str || str.length === 0) {
        return 0;
    }

    const frequencies = new Map();
    for (const ch of str) {
        frequencies.set(ch, (frequencies.get(ch) || 0) + 1);
    }

    let entropyPerChar = 0;
    for (const count of frequencies.values()) {
        const p = count / str.length;
        entropyPerChar -= p * Math.log2(p);
    }

    return entropyPerChar * str.length;
}

function validateJwtSecret(secret) {
    const trimmed = String(secret || "").trim();

    if (!trimmed) {
        return {
            valid: false,
            reason: "JWT_SECRET is required and must be set in the environment."
        };
    }

    if (isPlaceholderSecret(trimmed)) {
        return {
            valid: false,
            reason: "JWT_SECRET must not use a placeholder or default value."
        };
    }

    if (trimmed.length < 32) {
        return {
            valid: false,
            reason: "JWT_SECRET must be at least 32 characters long."
        };
    }

    const uniqueChars = new Set(trimmed).size;
    const entropyBits = calculateShannonEntropyBits(trimmed);
    if (uniqueChars < 10 || entropyBits < 96) {
        return {
            valid: false,
            reason:
                "JWT_SECRET has insufficient entropy. Generate one with crypto.randomBytes(32).toString('hex')."
        };
    }

    return { valid: true };
}

function validateEncryptionKeyHex(hexKey) {
    const trimmed = String(hexKey || "").trim();

    if (!trimmed) {
        return {
            valid: false,
            reason: "ENCRYPTION_KEY is required and must be set in the environment."
        };
    }

    if (isPlaceholderSecret(trimmed)) {
        return {
            valid: false,
            reason: "ENCRYPTION_KEY must not use a placeholder or default value."
        };
    }

    if (!/^[0-9a-fA-F]{64}$/.test(trimmed)) {
        return {
            valid: false,
            reason: "ENCRYPTION_KEY must be exactly 64 hexadecimal characters (32 bytes / 256 bits)."
        };
    }

    if (/^0+$/.test(trimmed)) {
        return {
            valid: false,
            reason: "ENCRYPTION_KEY must not be an all-zero key."
        };
    }

    const keyBuffer = Buffer.from(trimmed, "hex");
    const uniqueBytes = new Set(keyBuffer).size;
    if (uniqueBytes < 16) {
        return {
            valid: false,
            reason:
                "ENCRYPTION_KEY has insufficient byte entropy. Generate one with crypto.randomBytes(32).toString('hex')."
        };
    }

    return { valid: true, keyBuffer };
}

function validateAuthCredentialPair(username, password, label, minPasswordLength = 12) {
    const errors = [];
    const trimmedUser = String(username || "").trim();
    const trimmedPass = String(password || "").trim();

    if (!trimmedUser) {
        errors.push(`${label} username is required.`);
    }

    if (!trimmedPass) {
        errors.push(`${label} password is required.`);
    } else if (isPlaceholderSecret(trimmedPass)) {
        errors.push(`${label} password must not use a placeholder or weak default.`);
    } else if (trimmedPass.length < minPasswordLength) {
        errors.push(`${label} password must be at least ${minPasswordLength} characters long.`);
    }

    return errors;
}

function validateSecurityConfig(envSource = process.env) {
    const errors = [];

    const jwtCheck = validateJwtSecret(envSource.JWT_SECRET);
    if (!jwtCheck.valid) {
        errors.push(jwtCheck.reason);
    }

    const encCheck = validateEncryptionKeyHex(envSource.ENCRYPTION_KEY);
    if (!encCheck.valid) {
        errors.push(encCheck.reason);
    }

    errors.push(
        ...validateAuthCredentialPair(
            envSource.AUTH_USERNAME,
            envSource.AUTH_PASSWORD,
            "AUTH_USERNAME / AUTH_PASSWORD",
            12
        )
    );

    const hasServiceUser = Boolean(String(envSource.AUTH_SERVICE_USERNAME || "").trim());
    const hasServicePass = Boolean(String(envSource.AUTH_SERVICE_PASSWORD || "").trim());

    if (hasServiceUser || hasServicePass) {
        const serviceUser = String(envSource.AUTH_SERVICE_USERNAME || "").trim();
        const servicePass = String(envSource.AUTH_SERVICE_PASSWORD || "").trim();

        // Allow placeholder-only template values only if BOTH are omitted; if set, validate strictly
        errors.push(
            ...validateAuthCredentialPair(
                serviceUser,
                servicePass,
                "AUTH_SERVICE_USERNAME / AUTH_SERVICE_PASSWORD",
                16
            )
        );

        const demoUser = String(envSource.AUTH_USERNAME || "").trim();
        if (serviceUser && demoUser && serviceUser === demoUser) {
            errors.push(
                "AUTH_SERVICE_USERNAME must be distinct from AUTH_USERNAME so elevated encrypted-response scope stays isolated."
            );
        }
    }

    const rawTrustProxy = String(envSource.TRUST_PROXY || "").trim().toLowerCase();
    if (rawTrustProxy === "true") {
        errors.push(
            "TRUST_PROXY=true is unsafe because it trusts arbitrary proxy chains. Use 0 (local) or a small hop count like 1."
        );
    }

    if (errors.length > 0) {
        const configError = new Error(
            `Security configuration validation failed:\n- ${errors.join("\n- ")}`
        );
        configError.code = "INVALID_SECURITY_CONFIG";
        configError.validationErrors = errors;
        throw configError;
    }

    return {
        valid: true,
        serviceAuthEnabled: hasServiceUser && hasServicePass
    };
}

const MAX_FILE_SIZE_MB = parsePositiveNumber(process.env.MAX_FILE_SIZE_MB, 5);

module.exports = {
    PORT: parsePort(process.env.PORT, 5000),
    NODE_ENV: process.env.NODE_ENV || "development",
    TRUST_PROXY: parseTrustProxy(process.env.TRUST_PROXY),
    ALLOWED_ORIGINS: parseAllowedOrigins(process.env.ALLOWED_ORIGINS),
    JSON_BODY_LIMIT: process.env.JSON_BODY_LIMIT || "100kb",
    UPLOAD_DIR: path.resolve(PROJECT_ROOT, process.env.UPLOAD_DIR || "uploads"),
    MAX_FILE_SIZE_MB,
    MAX_FILE_SIZE_BYTES: Math.floor(MAX_FILE_SIZE_MB * 1024 * 1024),
    IMAGE_MAX_DIMENSION: parsePositiveInt(process.env.IMAGE_MAX_DIMENSION, 2048),
    IMAGE_MAX_PIXELS: parsePositiveInt(process.env.IMAGE_MAX_PIXELS, 25000000),
    JWT_SECRET: (process.env.JWT_SECRET || "").trim(),
    JWT_EXPIRES_IN: (process.env.JWT_EXPIRES_IN || "15m").trim(),
    JWT_ISSUER: (process.env.JWT_ISSUER || "bilingual-vision-extraction").trim(),
    JWT_AUDIENCE: (process.env.JWT_AUDIENCE || "bilingual-vision-api").trim(),
    AUTH_USERNAME: (process.env.AUTH_USERNAME || "").trim(),
    AUTH_PASSWORD: (process.env.AUTH_PASSWORD || "").trim(),
    AUTH_SERVICE_USERNAME: (process.env.AUTH_SERVICE_USERNAME || "").trim(),
    AUTH_SERVICE_PASSWORD: (process.env.AUTH_SERVICE_PASSWORD || "").trim(),
    ENCRYPTION_KEY: (process.env.ENCRYPTION_KEY || "").trim(),
    RATE_LIMIT_WINDOW_MS: parsePositiveInt(process.env.RATE_LIMIT_WINDOW_MS, 60000),
    RATE_LIMIT_AUTH_MAX: parsePositiveInt(process.env.RATE_LIMIT_AUTH_MAX, 10),
    RATE_LIMIT_UPLOAD_MAX: parsePositiveInt(process.env.RATE_LIMIT_UPLOAD_MAX, 20),
    RATE_LIMIT_EXTRACT_MAX: parsePositiveInt(process.env.RATE_LIMIT_EXTRACT_MAX, 10),
    MAX_CONCURRENT_EXTRACTIONS: parsePositiveInt(process.env.MAX_CONCURRENT_EXTRACTIONS, 3),
    GEMINI_API_KEY: (process.env.GEMINI_API_KEY || "").trim(),
    GEMINI_MODEL: (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim(),
    GEMINI_TIMEOUT_MS: parsePositiveInt(process.env.GEMINI_TIMEOUT_MS, 30000),
    parseTrustProxy,
    isPlaceholderSecret,
    calculateShannonEntropyBits,
    validateJwtSecret,
    validateEncryptionKeyHex,
    validateSecurityConfig
};
