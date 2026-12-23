function createConcurrencyLimiter({
    maxConcurrent = 3,
    retryAfterSeconds = 5,
    message = "The server is currently processing the maximum number of concurrent extractions. Please retry shortly."
} = {}) {
    let inFlight = 0;

    function concurrencyLimiterMiddleware(req, res, next) {
        if (inFlight >= maxConcurrent) {
            res.set("Retry-After", String(retryAfterSeconds));
            return res.status(503).json({
                success: false,
                message
            });
        }

        inFlight += 1;
        let released = false;

        const release = () => {
            if (!released) {
                released = true;
                inFlight = Math.max(0, inFlight - 1);
            }
        };

        res.on("finish", release);
        res.on("close", release);

        return next();
    }

    concurrencyLimiterMiddleware.getInFlightCount = () => inFlight;

    return concurrencyLimiterMiddleware;
}

module.exports = {
    createConcurrencyLimiter
};
