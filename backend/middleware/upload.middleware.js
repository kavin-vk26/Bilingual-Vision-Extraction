const crypto = require("crypto");
const fs = require("fs");
const multer = require("multer");

const { UPLOAD_DIR, MAX_FILE_SIZE_BYTES } = require("../config/env");
const {
    CANONICAL_EXTENSION_BY_MIME,
    sanitizeOriginalFilename,
    validateDeclaredFileType,
    verifyFileSignature
} = require("../utils/fileValidation");
const { validateSinglePagePdfFile } = require("../utils/pdfValidation");
const { cleanupFile } = require("../utils/fileCleanup");

const UPLOAD_FIELD_NAME = "document";

const storage = multer.diskStorage({
    destination(req, file, cb) {
        try {
            fs.mkdirSync(UPLOAD_DIR, { recursive: true });
            cb(null, UPLOAD_DIR);
        } catch (err) {
            cb(err);
        }
    },
    filename(req, file, cb) {
        const normalizedMime = String(file.mimetype || "").toLowerCase().trim();
        const canonicalExt = CANONICAL_EXTENSION_BY_MIME[normalizedMime] || "";
        const safeFilename = `${crypto.randomUUID()}${canonicalExt}`;
        cb(null, safeFilename);
    }
});

function fileFilter(req, file, cb) {
    const check = validateDeclaredFileType(file.originalname, file.mimetype);
    if (!check.valid) {
        const err = new Error(check.reason);
        err.status = 415;
        return cb(err, false);
    }

    return cb(null, true);
}

const multerUpload = multer({
    storage,
    fileFilter,
    limits: {
        fileSize: MAX_FILE_SIZE_BYTES,
        files: 1
    }
});

const uploadSingleDocument = multerUpload.single(UPLOAD_FIELD_NAME);

async function validateUploadedDocument(req, res, next) {
    if (!req.file) {
        const err = new Error(
            `No file uploaded. Please attach a PDF, JPG, JPEG, or PNG file under the '${UPLOAD_FIELD_NAME}' field.`
        );
        err.status = 400;
        return next(err);
    }

    try {
        const signatureCheck = await verifyFileSignature(req.file.path, req.file.mimetype);

        if (!signatureCheck.valid) {
            await cleanupFile(req.file.path);
            const err = new Error("File content does not match the declared file type or is corrupted.");
            err.status = 400;
            return next(err);
        }

        let pageCount = null;
        if (signatureCheck.detectedMime === "application/pdf") {
            const pdfCheck = await validateSinglePagePdfFile(req.file.path);
            if (!pdfCheck.valid) {
                await cleanupFile(req.file.path);
                const err = new Error(pdfCheck.reason);
                err.status = 400;
                err.code = pdfCheck.code;
                return next(err);
            }
            pageCount = pdfCheck.pageCount;
        }

        req.fileValidation = {
            sanitizedOriginalName: sanitizeOriginalFilename(req.file.originalname),
            detectedMimeType: signatureCheck.detectedMime,
            pageCount
        };

        return next();
    } catch (err) {
        await cleanupFile(req.file.path).catch(() => {});
        return next(err);
    }
}

module.exports = {
    UPLOAD_FIELD_NAME,
    uploadSingleDocument,
    validateUploadedDocument
};
