const express = require("express");
const cors = require("cors");
const helmet = require("helmet");

const { ALLOWED_ORIGINS, JSON_BODY_LIMIT } = require("./config/env");
const healthRoutes = require("./routes/health.routes");
const uploadRoutes = require("./routes/upload.routes");
const visionRoutes = require("./routes/vision.routes");
const extractionRoutes = require("./routes/extraction.routes");
const notFound = require("./middleware/notFound");
const errorHandler = require("./middleware/errorHandler");

const app = express();

// Trust first proxy when deployed behind a TLS-terminating reverse proxy
app.set("trust proxy", 1);

// Security HTTP headers
app.use(helmet());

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
    exposedHeaders: ["X-Document-Id"]
};

app.use(cors(corsOptions));

// Parse JSON request bodies with an explicit size limit
app.use(express.json({ limit: JSON_BODY_LIMIT }));

// API routes
app.use("/api/v1", healthRoutes);
app.use("/api/v1", uploadRoutes);
app.use("/api/v1", visionRoutes);
app.use("/api/v1", extractionRoutes);

// JSON 404 handler for unmatched routes
app.use(notFound);

// Centralized error handler
app.use(errorHandler);

module.exports = app;
