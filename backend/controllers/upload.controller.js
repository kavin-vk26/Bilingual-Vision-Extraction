const { cleanupFile } = require("../utils/fileCleanup");
const { sanitizeOriginalFilename } = require("../utils/fileValidation");

async function handleDocumentUpload(req, res, next) {
    const file = req.file;

    if (!file) {
        const err = new Error("No file uploaded.");
        err.status = 400;
        return next(err);
    }

    try {
        const documentMetadata = {
            storedFilename: file.filename,
            originalFilename:
                req.fileValidation?.sanitizedOriginalName ||
                sanitizeOriginalFilename(file.originalname),
            mimeType: req.fileValidation?.detectedMimeType || file.mimetype,
            sizeBytes: file.size,
            uploadedAt: new Date().toISOString()
        };

        // Temporary file is removed immediately once processing finishes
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
        return next(err);
    } finally {
        await cleanupFile(file.path).catch(() => {});
    }
}

module.exports = {
    handleDocumentUpload
};
