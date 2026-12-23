const express = require("express");
const { RATE_LIMIT_WINDOW_MS, RATE_LIMIT_AUTH_MAX } = require("../config/env");
const { createRateLimiter } = require("../middleware/rateLimiter");
const noStoreHeaders = require("../middleware/noStore");
const { handleIssueToken } = require("../controllers/auth.controller");

const router = express.Router();

// Brute-force protection on authentication endpoint (keyed strictly by client IP)
const authRateLimiter = createRateLimiter({
    name: "auth",
    windowMs: RATE_LIMIT_WINDOW_MS,
    max: RATE_LIMIT_AUTH_MAX,
    keyGenerator: (req) =>
        `auth:ip:${req.ip || req.socket?.remoteAddress || "unknown"}`,
    message: "Too many authentication attempts. Please wait before trying again."
});

router.post("/auth/token", noStoreHeaders, authRateLimiter, handleIssueToken);

module.exports = router;
