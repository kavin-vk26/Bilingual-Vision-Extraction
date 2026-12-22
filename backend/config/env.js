require("dotenv").config();

function parsePort(value, fallback = 5000) {
    const parsed = Number.parseInt(value, 10);
    return Number.isInteger(parsed) && parsed > 0 && parsed <= 65535
        ? parsed
        : fallback;
}

function parseAllowedOrigins(value) {
    if (!value || !value.trim()) {
        return ["http://localhost:5000", "http://127.0.0.1:5000"];
    }

    return value
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean);
}

module.exports = {
    PORT: parsePort(process.env.PORT, 5000),
    NODE_ENV: process.env.NODE_ENV || "development",
    ALLOWED_ORIGINS: parseAllowedOrigins(process.env.ALLOWED_ORIGINS),
    JSON_BODY_LIMIT: process.env.JSON_BODY_LIMIT || "100kb"
};
