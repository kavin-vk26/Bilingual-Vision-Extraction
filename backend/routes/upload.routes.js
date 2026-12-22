const express = require("express");
const {
    uploadSingleDocument,
    validateUploadedDocument
} = require("../middleware/upload.middleware");
const { handleDocumentUpload } = require("../controllers/upload.controller");

const router = express.Router();

router.post(
    "/upload",
    uploadSingleDocument,
    validateUploadedDocument,
    handleDocumentUpload
);

module.exports = router;
