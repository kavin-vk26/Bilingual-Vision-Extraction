const express = require("express");
const {
    RATE_LIMIT_WINDOW_MS,
    RATE_LIMIT_UPLOAD_MAX
} = require("../config/env");
const { SCOPES } = require("../services/jwt.service");
const { requireAuth } = require("../middleware/auth.middleware");
const { createRateLimiter } = require("../middleware/rateLimiter");
const noStoreHeaders = require("../middleware/noStore");
const {
    uploadSingleDocument,
    validateUploadedDocument
} = require("../middleware/upload.middleware");
const { handleDocumentUpload } = require("../controllers/upload.controller");

const router = express.Router();

const uploadRateLimiter = createRateLimiter({
    name: "upload",
    windowMs: RATE_LIMIT_WINDOW_MS,
    max: RATE_LIMIT_UPLOAD_MAX,
    message: "Upload rate limit exceeded. Please wait before uploading again."
});

router.post(
    "/upload",
    noStoreHeaders,
    requireAuth([SCOPES.UPLOAD]),
    uploadRateLimiter,
    uploadSingleDocument,
    validateUploadedDocument,
    handleDocumentUpload
);

module.exports = router;
