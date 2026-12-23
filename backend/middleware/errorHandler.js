const multer = require("multer");
const { MAX_FILE_SIZE_MB } = require("../config/env");
const { sanitizeLogMessage } = require("../utils/logSanitizer");

function mapMulterError(err) {
    switch (err.code) {
        case "LIMIT_FILE_SIZE":
            return {
                statusCode: 413,
                message: `File exceeds the maximum allowed size of ${MAX_FILE_SIZE_MB} MB`
            };
        case "LIMIT_FILE_COUNT":
            return {
                statusCode: 400,
                message: "Only one file can be uploaded per request"
            };
        case "LIMIT_UNEXPECTED_FILE":
            return {
                statusCode: 400,
                message: "Unexpected upload field. Please upload a single file under the 'document' field."
            };
        default:
            return {
                statusCode: 400,
                message: "File upload failed"
            };
    }
}

function errorHandler(err, req, res, next) {
    if (res.headersSent) {
        return next(err);
    }

    if (err instanceof multer.MulterError) {
        const mapped = mapMulterError(err);
        console.error(`[${mapped.statusCode}] MulterError: ${err.code}`);
        return res.status(mapped.statusCode).json({
            success: false,
            message: mapped.message
        });
    }

    const statusCode =
        Number.isInteger(err.status)
            ? err.status
            : Number.isInteger(err.statusCode)
                ? err.statusCode
                : 500;

    const isProduction = process.env.NODE_ENV === "production";

    const safeLogMessage = sanitizeLogMessage(err.message || "Unhandled error");
    console.error(`[${statusCode}] ${safeLogMessage}`);

    if (statusCode >= 500) {
        const safeClientMessage = err.isGeminiError
            ? err.message
            : isProduction
                ? "Internal server error"
                : err.message || "Internal server error";

        return res.status(statusCode).json({
            success: false,
            message: safeClientMessage
        });
    }

    let clientMessage = err.message || "Request failed";
    if (err.type === "entity.too.large") {
        clientMessage = "Request payload too large";
    } else if (err.type === "entity.parse.failed") {
        clientMessage = "Invalid JSON payload";
    }

    return res.status(statusCode).json({
        success: false,
        message: clientMessage
    });
}

module.exports = errorHandler;

