const { performance } = require("perf_hooks");
const { cleanupFile } = require("../utils/fileCleanup");
const { preprocessDocument } = require("../services/imagePreprocessor.service");
const { extractTenancyContract } = require("../services/extraction.service");
const { encryptJson, DEFAULT_AAD } = require("../services/encryption.service");
const { SCOPES } = require("../services/jwt.service");
const { hasScope } = require("../middleware/auth.middleware");

function isEncryptedResponseRequested(req) {
    const header = req.get("x-encrypted-response");
    return typeof header === "string" && header.trim().toLowerCase() === "true";
}

function createExtractHandler({
    extractContract = extractTenancyContract,
    encryptPayload = encryptJson
} = {}) {
    return async function handleContractExtraction(req, res, next) {
        const file = req.file;

        if (!file) {
            const err = new Error("No file uploaded.");
            err.status = 400;
            return next(err);
        }

        const wantsEncrypted = isEncryptedResponseRequested(req);

        // Enforce dedicated scope BEFORE running Sharp or Gemini to avoid wasted compute/quota
        if (wantsEncrypted && !hasScope(req.auth, SCOPES.EXTRACT_ENCRYPTED)) {
            await cleanupFile(file.path).catch(() => {});
            const err = new Error(
                "Encrypted response envelopes require authorized service credentials with the 'documents:extract:encrypted' scope."
            );
            err.status = 403;
            err.code = "ENCRYPTED_RESPONSE_FORBIDDEN";
            return next(err);
        }

        // Measure end-to-end extraction time: preprocessing + temp cleanup + Gemini + Zod validation
        const startTime = performance.now();

        try {
            const detectedMimeType =
                req.fileValidation?.detectedMimeType || file.mimetype;

            const processed = await preprocessDocument(file.path, detectedMimeType);

            // Delete temporary file BEFORE external network call to Gemini
            await cleanupFile(file.path);

            const extractedResult = await extractContract({
                buffer: processed.buffer,
                mimeType: processed.mimeType,
                startTime
            });

            res.set("Cache-Control", "no-store");
            res.set("Pragma", "no-cache");

            if (wantsEncrypted) {
                const encryptedEnvelope = encryptPayload(extractedResult, {
                    aad: DEFAULT_AAD
                });
                return res.status(200).json(encryptedEnvelope);
            }

            // Return the exact assessment JSON schema verbatim (no extra wrapper keys)
            return res.status(200).json(extractedResult);
        } catch (err) {
            await cleanupFile(file.path).catch(() => {});
            return next(err);
        } finally {
            await cleanupFile(file.path).catch(() => {});
        }
    };
}

const handleContractExtraction = createExtractHandler();

module.exports = {
    isEncryptedResponseRequested,
    createExtractHandler,
    handleContractExtraction
};
