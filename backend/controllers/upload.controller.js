const { cleanupFile } = require("../utils/fileCleanup");
const { sanitizeOriginalFilename } = require("../utils/fileValidation");
const { preprocessDocument } = require("../services/imagePreprocessor.service");

async function handleDocumentUpload(req, res, next) {
    const file = req.file;

    if (!file) {
        const err = new Error("No file uploaded.");
        err.status = 400;
        return next(err);
    }

    try {
        const detectedMimeType =
            req.fileValidation?.detectedMimeType || file.mimetype;

        // Preprocess JPG/PNG images via Sharp; pass PDFs through without rasterization
        const processed = await preprocessDocument(file.path, detectedMimeType);

        const documentMetadata = {
            storedFilename: file.filename,
            originalFilename:
                req.fileValidation?.sanitizedOriginalName ||
                sanitizeOriginalFilename(file.originalname),
            mimeType: processed.mimeType,
            sizeBytes: file.size,
            uploadedAt: new Date().toISOString(),
            preprocessing: processed.preprocessing
        };

        // Remove temporary file before sending 200 OK
        const cleanupResult = await cleanupFile(file.path);

        return res.status(200).json({
            success: true,
            message: "Document uploaded and validated successfully",
            data: {
                ...documentMetadata,
                tempFileCleanedUp: cleanupResult.deleted
            }
        });
    } catch (err) {
        // Guarantee temp file deletion BEFORE errorHandler sends the HTTP error response
        await cleanupFile(file.path).catch(() => {});
        return next(err);
    } finally {
        await cleanupFile(file.path).catch(() => {});
    }
}

module.exports = {
    handleDocumentUpload
};
