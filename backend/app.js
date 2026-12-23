const express = require("express");
const cors = require("cors");
const helmet = require("helmet");

const {
    NODE_ENV,
    TRUST_PROXY,
    ALLOWED_ORIGINS,
    JSON_BODY_LIMIT
} = require("./config/env");
const healthRoutes = require("./routes/health.routes");
const authRoutes = require("./routes/auth.routes");
const uploadRoutes = require("./routes/upload.routes");
const visionRoutes = require("./routes/vision.routes");
const extractionRoutes = require("./routes/extraction.routes");
const notFound = require("./middleware/notFound");
const errorHandler = require("./middleware/errorHandler");

function createApp(options = {}) {
    const app = express();

    const trustProxy =
        options.trustProxy !== undefined ? options.trustProxy : TRUST_PROXY;
    const isProduction =
        (options.nodeEnv || NODE_ENV) === "production";

    // Default false locally so client-forged X-Forwarded-For headers cannot spoof req.ip.
    // Set TRUST_PROXY=1 only behind a single trusted TLS-terminating reverse proxy.
    app.set("trust proxy", trustProxy);

    // Explicit security HTTP headers (HSTS enabled only in production HTTPS deployments)
    app.use(
        helmet({
            contentSecurityPolicy: {
                directives: {
                    defaultSrc: ["'none'"],
                    frameAncestors: ["'none'"]
                }
            },
            frameguard: { action: "deny" },
            referrerPolicy: { policy: "no-referrer" },
            hsts: isProduction
                ? { maxAge: 31536000, includeSubDomains: true }
                : false
        })
    );

    // Strict CORS allowlist based on environment configuration
    const corsOptions = {
        origin(origin, callback) {
            // Allow requests without an Origin header (e.g., curl, same-origin, health checks)
            if (!origin || ALLOWED_ORIGINS.includes(origin)) {
                return callback(null, true);
            }

            const corsError = new Error("Origin not allowed by CORS");
            corsError.status = 403;
            return callback(corsError);
        },
        methods: ["GET", "POST", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization", "X-Encrypted-Response"],
        exposedHeaders: [
            "X-Document-Id",
            "RateLimit-Limit",
            "RateLimit-Remaining",
            "RateLimit-Reset",
            "Retry-After"
        ]
    };

    app.use(cors(corsOptions));

    // Parse JSON request bodies with an explicit size limit
    app.use(express.json({ limit: JSON_BODY_LIMIT }));

    // Public liveness and authentication routes
    app.use("/api/v1", healthRoutes);
    app.use("/api/v1", authRoutes);

    // Protected document processing routes (JWT + rate limits + concurrency guard)
    app.use("/api/v1", uploadRoutes);
    app.use("/api/v1", visionRoutes);
    app.use("/api/v1", extractionRoutes);

    // JSON 404 handler for unmatched routes
    app.use(notFound);

    // Centralized error handler (with log sanitization and safe production masking)
    app.use(errorHandler);

    return app;
}

const app = createApp();
app.createApp = createApp;

module.exports = app;
