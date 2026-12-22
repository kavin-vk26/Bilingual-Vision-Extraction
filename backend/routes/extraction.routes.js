const express = require("express");
const {
    uploadSingleDocument,
    validateUploadedDocument
} = require("../middleware/upload.middleware");
const { handleContractExtraction } = require("../controllers/extraction.controller");

const router = express.Router();

router.post(
    "/extract",
    uploadSingleDocument,
    validateUploadedDocument,
    handleContractExtraction
);

module.exports = router;
