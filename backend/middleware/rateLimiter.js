function createRateLimiter({
    windowMs = 60000,
    max = 20,
    keyGenerator,
    message = "Too many requests. Please wait before trying again.",
    name = "default"
} = {}) {
    const hits = new Map();

    // Periodic cleanup prevents unbounded memory growth; .unref() ensures Node exits cleanly
    const cleanupIntervalMs = Math.max(windowMs, 30000);
    const cleanupTimer = setInterval(() => {
        const now = Date.now();
        for (const [key, entry] of hits.entries()) {
            if (entry.resetAt <= now) {
                hits.delete(key);
            }
        }
    }, cleanupIntervalMs);

    if (typeof cleanupTimer.unref === "function") {
        cleanupTimer.unref();
    }

    const resolveKey =
        typeof keyGenerator === "function"
            ? keyGenerator
            : (req) => {
                  if (req.auth?.subject) {
                      return `${name}:sub:${req.auth.subject}`;
                  }
                  const ip = req.ip || req.socket?.remoteAddress || "unknown";
                  return `${name}:ip:${ip}`;
              };

    function rateLimiterMiddleware(req, res, next) {
        const now = Date.now();
        const key = resolveKey(req);
        let entry = hits.get(key);

        if (!entry || entry.resetAt <= now) {
            entry = {
                count: 0,
                resetAt: now + windowMs
            };
            hits.set(key, entry);
        }

        entry.count += 1;

        const remaining = Math.max(0, max - entry.count);
        const resetSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

        res.set("RateLimit-Limit", String(max));
        res.set("RateLimit-Remaining", String(remaining));
        res.set("RateLimit-Reset", String(resetSeconds));

        if (entry.count > max) {
            res.set("Retry-After", String(resetSeconds));
            return res.status(429).json({
                success: false,
                message
            });
        }

        return next();
    }

    rateLimiterMiddleware.reset = () => {
        hits.clear();
    };

    rateLimiterMiddleware.stopCleanup = () => {
        clearInterval(cleanupTimer);
    };

    return rateLimiterMiddleware;
}

module.exports = {
    createRateLimiter
};
