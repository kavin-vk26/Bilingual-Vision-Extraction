const fs = require("fs");
const path = require("path");

const ALLOWED_MIME_TO_EXTENSIONS = Object.freeze({
    "application/pdf": [".pdf"],
    "image/jpeg": [".jpg", ".jpeg"],
    "image/png": [".png"]
});

const CANONICAL_EXTENSION_BY_MIME = Object.freeze({
    "application/pdf": ".pdf",
    "image/jpeg": ".jpg",
    "image/png": ".png"
});

const MAGIC_BYTES = Object.freeze({
    pdf: [0x25, 0x50, 0x44, 0x46, 0x2d], // %PDF-
    png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    jpeg: [0xff, 0xd8, 0xff]
});

function matchesBytes(buffer, signature) {
    if (!Buffer.isBuffer(buffer) || buffer.length < signature.length) {
        return false;
    }

    for (let i = 0; i < signature.length; i += 1) {
        if (buffer[i] !== signature[i]) {
            return false;
        }
    }

    return true;
}

function sanitizeOriginalFilename(originalName) {
    const base = path.basename(String(originalName || "")).trim();
    const cleaned = base
        .replace(/[^\w.\-\s]/g, "_")
        .replace(/\s+/g, "_")
        .replace(/_+/g, "_")
        .replace(/^\.+/, "")
        .slice(0, 100);

    return cleaned || "unnamed";
}

function validateDeclaredFileType(originalName, mimeType) {
    const normalizedMime = String(mimeType || "").toLowerCase().trim();
    const extension = path.extname(String(originalName || "")).toLowerCase();
    const allowedExtensions = ALLOWED_MIME_TO_EXTENSIONS[normalizedMime];

    if (!allowedExtensions) {
        return {
            valid: false,
            reason: "Unsupported file type. Only PDF, JPG, JPEG, and PNG files are allowed."
        };
    }

    if (!allowedExtensions.includes(extension)) {
        return {
            valid: false,
            reason: "File extension does not match the declared file type."
        };
    }

    return {
        valid: true,
        mimeType: normalizedMime,
        extension,
        canonicalExtension: CANONICAL_EXTENSION_BY_MIME[normalizedMime]
    };
}

function detectSignatureFromBuffer(buffer) {
    if (matchesBytes(buffer, MAGIC_BYTES.pdf)) {
        return "application/pdf";
    }
    if (matchesBytes(buffer, MAGIC_BYTES.png)) {
        return "image/png";
    }
    if (matchesBytes(buffer, MAGIC_BYTES.jpeg)) {
        return "image/jpeg";
    }
    return null;
}

async function verifyFileSignature(filePath, expectedMimeType) {
    const normalizedExpected = String(expectedMimeType || "").toLowerCase().trim();
    const headerBuffer = Buffer.alloc(8);
    let fileHandle;

    try {
        fileHandle = await fs.promises.open(filePath, "r");
        const { bytesRead } = await fileHandle.read(headerBuffer, 0, headerBuffer.length, 0);
        const detectedMime = detectSignatureFromBuffer(headerBuffer.subarray(0, bytesRead));

        return {
            valid: detectedMime !== null && detectedMime === normalizedExpected,
            detectedMime,
            expectedMime: normalizedExpected
        };
    } finally {
        if (fileHandle) {
            await fileHandle.close();
        }
    }
}

module.exports = {
    ALLOWED_MIME_TO_EXTENSIONS,
    CANONICAL_EXTENSION_BY_MIME,
    sanitizeOriginalFilename,
    validateDeclaredFileType,
    detectSignatureFromBuffer,
    verifyFileSignature
};
