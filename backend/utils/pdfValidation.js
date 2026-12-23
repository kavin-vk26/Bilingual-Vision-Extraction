const fs = require("fs");
const { PDFDocument } = require("pdf-lib");

function isEncryptedPdfError(err) {
    const name = String(err?.name || "");
    const message = String(err?.message || "");
    return (
        name === "EncryptedPDFError" ||
        /encrypted/i.test(name) ||
        /encrypted|password/i.test(message)
    );
}

async function validateSinglePagePdfBuffer(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        return {
            valid: false,
            code: "PDF_EMPTY",
            reason: "Uploaded PDF file is empty."
        };
    }

    try {
        const pdfDoc = await PDFDocument.load(buffer, {
            ignoreEncryption: false
        });

        const pageCount = pdfDoc.getPageCount();
        if (pageCount === 0) {
            return {
                valid: false,
                code: "PDF_EMPTY",
                pageCount,
                reason: "Uploaded PDF contains no pages."
            };
        }

        if (pageCount > 1) {
            return {
                valid: false,
                code: "PDF_MULTIPAGE",
                pageCount,
                reason: `Only single-page PDF documents are supported (uploaded PDF has ${pageCount} pages).`
            };
        }

        return {
            valid: true,
            pageCount: 1
        };
    } catch (err) {
        if (isEncryptedPdfError(err)) {
            return {
                valid: false,
                code: "PDF_ENCRYPTED",
                reason: "Encrypted or password-protected PDF files are not supported."
            };
        }

        return {
            valid: false,
            code: "PDF_MALFORMED",
            reason: "Uploaded PDF is malformed or corrupted and cannot be processed."
        };
    }
}

async function validateSinglePagePdfFile(filePath) {
    const buffer = await fs.promises.readFile(filePath);
    return validateSinglePagePdfBuffer(buffer);
}

module.exports = {
    validateSinglePagePdfBuffer,
    validateSinglePagePdfFile
};
