const { cleanupFile } = require("../utils/fileCleanup");
const { sanitizeOriginalFilename } = require("../utils/fileValidation");
const { preprocessDocument } = require("../services/imagePreprocessor.service");
const { analyzeDocumentWithGemini } = require("../services/gemini.service");

function createVisionAnalyzeHandler({
    analyzeDocument = analyzeDocumentWithGemini
} = {}) {
    return async function handleVisionAnalyze(req, res, next) {
        const file = req.file;

        if (!file) {
            const err = new Error("No file uploaded.");
            err.status = 400;
            return next(err);
        }

        try {
            const detectedMimeType =
                req.fileValidation?.detectedMimeType || file.mimetype;

            // 1. Preprocess PNG/JPEG via Sharp or pass PDF through into a bounded Buffer
            const processed = await preprocessDocument(file.path, detectedMimeType);

            // 2. Delete the temporary file BEFORE making the external network call to Gemini
            const cleanupResult = await cleanupFile(file.path);

            // 3. Submit the in-memory Buffer to Gemini Vision
            const analysis = await analyzeDocument({
                buffer: processed.buffer,
                mimeType: processed.mimeType
            });

            return res.status(200).json({
                success: true,
                message: "Document analyzed successfully",
                data: {
                    originalFilename:
                        req.fileValidation?.sanitizedOriginalName ||
                        sanitizeOriginalFilename(file.originalname),
                    mimeType: processed.mimeType,
                    sizeBytes: file.size,
                    tempFileCleanedUp: cleanupResult.deleted,
                    preprocessing: processed.preprocessing,
                    analysis
                }
            });
        } catch (err) {
            // Guarantee temporary file cleanup even if preprocessing fails before step 2
            await cleanupFile(file.path).catch(() => {});
            return next(err);
        } finally {
            await cleanupFile(file.path).catch(() => {});
        }
    };
}

const handleVisionAnalyze = createVisionAnalyzeHandler();

module.exports = {
    createVisionAnalyzeHandler,
    handleVisionAnalyze
};
