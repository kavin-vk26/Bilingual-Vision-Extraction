const path = require("path");
require("dotenv").config();

const PROJECT_ROOT = path.resolve(__dirname, "..", "..");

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

const MAX_FILE_SIZE_MB = parsePositiveNumber(process.env.MAX_FILE_SIZE_MB, 5);

module.exports = {
    PORT: parsePort(process.env.PORT, 5000),
    NODE_ENV: process.env.NODE_ENV || "development",
    ALLOWED_ORIGINS: parseAllowedOrigins(process.env.ALLOWED_ORIGINS),
    JSON_BODY_LIMIT: process.env.JSON_BODY_LIMIT || "100kb",
    UPLOAD_DIR: path.resolve(PROJECT_ROOT, process.env.UPLOAD_DIR || "uploads"),
    MAX_FILE_SIZE_MB,
    MAX_FILE_SIZE_BYTES: Math.floor(MAX_FILE_SIZE_MB * 1024 * 1024),
    IMAGE_MAX_DIMENSION: parsePositiveInt(process.env.IMAGE_MAX_DIMENSION, 2048),
    IMAGE_MAX_PIXELS: parsePositiveInt(process.env.IMAGE_MAX_PIXELS, 25000000),
    GEMINI_API_KEY: (process.env.GEMINI_API_KEY || "").trim(),
    GEMINI_MODEL: (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim(),
    GEMINI_TIMEOUT_MS: parsePositiveInt(process.env.GEMINI_TIMEOUT_MS, 30000)
};

