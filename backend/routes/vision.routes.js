const express = require("express");
const {
    uploadSingleDocument,
    validateUploadedDocument
} = require("../middleware/upload.middleware");
const { handleVisionAnalyze } = require("../controllers/vision.controller");

const router = express.Router();

router.post(
    "/vision/analyze",
    uploadSingleDocument,
    validateUploadedDocument,
    handleVisionAnalyze
);

module.exports = router;
