const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");

describe("Frontend file validation helpers", () => {
    let validation;
    let config;

    before(async () => {
        validation = await import("../frontend/src/utils/fileValidation.js");
        config = await import("../frontend/src/constants/uploadConfig.js");
    });

    it("accepts valid PDF, JPG, JPEG, and PNG files within 5 MB", () => {
        const samples = [
            { name: "tenancy.pdf", type: "application/pdf", size: 2048 },
            { name: "scan.jpg", type: "image/jpeg", size: 4096 },
            { name: "SCAN.JPEG", type: "image/jpeg", size: 4096 },
            { name: "contract.png", type: "image/png", size: config.MAX_FILE_SIZE_BYTES }
        ];

        for (const file of samples) {
            const result = validation.validateFileList([file]);
            assert.equal(result.valid, true, `Expected ${file.name} to be valid`);
            assert.equal(result.error, "");
            assert.equal(result.file, file);
        }
    });

    it("rejects unsupported file formats (.txt, .docx)", () => {
        const txtResult = validation.validateFileList([
            { name: "notes.txt", type: "text/plain", size: 120 }
        ]);
        assert.equal(txtResult.valid, false);
        assert.match(txtResult.error, /Unsupported file type/i);

        const docxResult = validation.validateFileList([
            {
                name: "lease.docx",
                type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                size: 1024
            }
        ]);
        assert.equal(docxResult.valid, false);
        assert.match(docxResult.error, /Unsupported file type/i);
    });

    it("rejects mismatched extension and MIME type", () => {
        const result = validation.validateFileList([
            { name: "photo.png", type: "application/pdf", size: 1024 }
        ]);
        assert.equal(result.valid, false);
        assert.match(result.error, /does not match/i);
    });

    it("rejects empty (0-byte) files", () => {
        const result = validation.validateFileList([
            { name: "empty.pdf", type: "application/pdf", size: 0 }
        ]);
        assert.equal(result.valid, false);
        assert.match(result.error, /empty/i);
    });

    it("rejects files larger than 5 MB", () => {
        const result = validation.validateFileList([
            { name: "large.pdf", type: "application/pdf", size: config.MAX_FILE_SIZE_BYTES + 1 }
        ]);
        assert.equal(result.valid, false);
        assert.match(result.error, /5 MB limit/i);
    });

    it("rejects dropping multiple files at once", () => {
        const result = validation.validateFileList([
            { name: "a.pdf", type: "application/pdf", size: 100 },
            { name: "b.pdf", type: "application/pdf", size: 100 }
        ]);
        assert.equal(result.valid, false);
        assert.match(result.error, /one document at a time/i);
    });

    it("formats byte sizes and resolves file type badges cleanly", () => {
        assert.equal(validation.formatFileSize(512), "512 B");
        assert.equal(validation.formatFileSize(1536), "1.5 KB");
        assert.equal(validation.formatFileSize(2.5 * 1024 * 1024), "2.50 MB");
        assert.equal(
            validation.getFileTypeInfo({ name: "lease.pdf", type: "application/pdf" }).badge,
            "PDF"
        );
        assert.equal(
            validation.getFileTypeInfo({ name: "scan.jpeg", type: "" }).badge,
            "JPG"
        );
    });

    it("classifies preview kinds for image, pdf, empty, and unsupported files", () => {
        assert.equal(validation.getPreviewKind(null), "none");
        assert.equal(
            validation.getPreviewKind({ name: "lease.pdf", type: "application/pdf" }),
            "pdf"
        );
        assert.equal(
            validation.getPreviewKind({ name: "scan.jpg", type: "image/jpeg" }),
            "image"
        );
        assert.equal(
            validation.getPreviewKind({ name: "page.png", type: "image/png" }),
            "image"
        );
        assert.equal(
            validation.getPreviewKind({ name: "fallback.PDF", type: "" }),
            "pdf"
        );
        assert.equal(
            validation.getPreviewKind({ name: "notes.txt", type: "text/plain" }),
            "unsupported"
        );
    });
});
