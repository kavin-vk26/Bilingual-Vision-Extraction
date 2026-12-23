const express = require("express");
const {
    RATE_LIMIT_WINDOW_MS,
    RATE_LIMIT_EXTRACT_MAX,
    MAX_CONCURRENT_EXTRACTIONS
} = require("../config/env");
const { SCOPES } = require("../services/jwt.service");
const { requireAuth } = require("../middleware/auth.middleware");
const { createRateLimiter } = require("../middleware/rateLimiter");
const { createConcurrencyLimiter } = require("../middleware/concurrencyLimiter");
const noStoreHeaders = require("../middleware/noStore");
const {
    uploadSingleDocument,
    validateUploadedDocument
} = require("../middleware/upload.middleware");
const { handleContractExtraction } = require("../controllers/extraction.controller");

const router = express.Router();

const extractRateLimiter = createRateLimiter({
    name: "extract",
    windowMs: RATE_LIMIT_WINDOW_MS,
    max: RATE_LIMIT_EXTRACT_MAX,
    message: "Extraction rate limit exceeded. Please wait before retrying."
});

const extractConcurrencyLimiter = createConcurrencyLimiter({
    maxConcurrent: MAX_CONCURRENT_EXTRACTIONS
});

router.post(
    "/extract",
    noStoreHeaders,
    requireAuth([SCOPES.EXTRACT]),
    extractRateLimiter,
    extractConcurrencyLimiter,
    uploadSingleDocument,
    validateUploadedDocument,
    handleContractExtraction
);

module.exports = router;
