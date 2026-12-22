function errorHandler(err, req, res, next) {
    if (res.headersSent) {
        return next(err);
    }

    const statusCode =
        Number.isInteger(err.status)
            ? err.status
            : Number.isInteger(err.statusCode)
                ? err.statusCode
                : 500;

    const isProduction = process.env.NODE_ENV === "production";

    console.error(`[${statusCode}] ${err.message || "Unhandled error"}`);

    if (statusCode >= 500) {
        return res.status(statusCode).json({
            success: false,
            message: isProduction
                ? "Internal server error"
                : err.message || "Internal server error"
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
