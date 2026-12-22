const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const app = require("../backend/app");
const { UPLOAD_DIR, MAX_FILE_SIZE_BYTES } = require("../backend/config/env");
const { cleanupFile } = require("../backend/utils/fileCleanup");

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png)$/i;

const SAMPLE_BUFFERS = {
    pdf: Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n"),
    png: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]),
    jpeg: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
};

function listUploadFiles() {
    if (!fs.existsSync(UPLOAD_DIR)) {
        return [];
    }
    return fs.readdirSync(UPLOAD_DIR);
}

async function postFile(baseUrl, { fieldName = "document", buffer, filename, mimeType }) {
    const formData = new FormData();
    if (buffer !== undefined) {
        formData.append(fieldName, new Blob([buffer], { type: mimeType }), filename);
    }

    const res = await fetch(`${baseUrl}/api/v1/upload`, {
        method: "POST",
        body: formData
    });

    const body = await res.json();
    return { status: res.status, body };
}

describe("POST /api/v1/upload", () => {
    let server;
    let baseUrl;

    before(async () => {
        server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
    });

    after(async () => {
        await new Promise((resolve) => server.close(resolve));
    });

    it("accepts a valid PDF, assigns a safe UUID filename, and cleans up the temp file", async () => {
        const { status, body } = await postFile(baseUrl, {
            buffer: SAMPLE_BUFFERS.pdf,
            filename: "tenancy-contract.pdf",
            mimeType: "application/pdf"
        });

        assert.equal(status, 200);
        assert.equal(body.success, true);
        assert.match(body.data.storedFilename, UUID_REGEX);
        assert.ok(body.data.storedFilename.endsWith(".pdf"));
        assert.equal(body.data.originalFilename, "tenancy-contract.pdf");
        assert.equal(body.data.mimeType, "application/pdf");
        assert.equal(body.data.sizeBytes, SAMPLE_BUFFERS.pdf.length);
        assert.equal(body.data.tempFileCleanedUp, true);
        assert.equal(body.data.path, undefined);
        assert.deepEqual(listUploadFiles(), []);
    });

    it("accepts a valid PNG and cleans up the temp file", async () => {
        const { status, body } = await postFile(baseUrl, {
            buffer: SAMPLE_BUFFERS.png,
            filename: "scan.png",
            mimeType: "image/png"
        });

        assert.equal(status, 200);
        assert.equal(body.success, true);
        assert.match(body.data.storedFilename, UUID_REGEX);
        assert.ok(body.data.storedFilename.endsWith(".png"));
        assert.equal(body.data.mimeType, "image/png");
        assert.equal(body.data.tempFileCleanedUp, true);
        assert.deepEqual(listUploadFiles(), []);
    });

    it("accepts a valid JPEG and sanitizes unsafe original filenames", async () => {
        const { status, body } = await postFile(baseUrl, {
            buffer: SAMPLE_BUFFERS.jpeg,
            filename: "../../evil contract (1).jpeg",
            mimeType: "image/jpeg"
        });

        assert.equal(status, 200);
        assert.equal(body.success, true);
        assert.match(body.data.storedFilename, UUID_REGEX);
        assert.ok(body.data.storedFilename.endsWith(".jpg"));
        assert.equal(body.data.originalFilename, "evil_contract_1_.jpeg");
        assert.equal(body.data.mimeType, "image/jpeg");
        assert.deepEqual(listUploadFiles(), []);
    });

    it("returns 400 JSON when no file is attached", async () => {
        const { status, body } = await postFile(baseUrl, {});

        assert.equal(status, 400);
        assert.equal(body.success, false);
        assert.match(body.message, /No file uploaded/i);
    });

    it("returns 400 JSON when uploaded under an unexpected field name", async () => {
        const { status, body } = await postFile(baseUrl, {
            fieldName: "wrongField",
            buffer: SAMPLE_BUFFERS.pdf,
            filename: "lease.pdf",
            mimeType: "application/pdf"
        });

        assert.equal(status, 400);
        assert.equal(body.success, false);
        assert.match(body.message, /Unexpected upload field/i);
        assert.deepEqual(listUploadFiles(), []);
    });

    it("returns 415 JSON for unsupported file types (.txt)", async () => {
        const { status, body } = await postFile(baseUrl, {
            buffer: Buffer.from("hello world"),
            filename: "notes.txt",
            mimeType: "text/plain"
        });

        assert.equal(status, 415);
        assert.equal(body.success, false);
        assert.match(body.message, /Unsupported file type/i);
        assert.deepEqual(listUploadFiles(), []);
    });

    it("returns 415 JSON when extension and declared MIME type disagree", async () => {
        const { status, body } = await postFile(baseUrl, {
            buffer: SAMPLE_BUFFERS.pdf,
            filename: "mismatch.png",
            mimeType: "application/pdf"
        });

        assert.equal(status, 415);
        assert.equal(body.success, false);
        assert.match(body.message, /does not match/i);
        assert.deepEqual(listUploadFiles(), []);
    });

    it("returns 400 JSON and deletes temp file when magic bytes are spoofed", async () => {
        const { status, body } = await postFile(baseUrl, {
            buffer: Buffer.from("this is plain text disguised as a pdf"),
            filename: "spoofed.pdf",
            mimeType: "application/pdf"
        });

        assert.equal(status, 400);
        assert.equal(body.success, false);
        assert.match(body.message, /does not match the declared file type/i);
        assert.deepEqual(listUploadFiles(), []);
    });

    it("returns 413 JSON and leaves no temp file when upload exceeds 5 MB", async () => {
        const oversizedPdf = Buffer.concat([
            SAMPLE_BUFFERS.pdf,
            Buffer.alloc(MAX_FILE_SIZE_BYTES + 1024, 0x41)
        ]);

        const { status, body } = await postFile(baseUrl, {
            buffer: oversizedPdf,
            filename: "huge.pdf",
            mimeType: "application/pdf"
        });

        assert.equal(status, 413);
        assert.equal(body.success, false);
        assert.match(body.message, /maximum allowed size of 5 MB/i);
        assert.deepEqual(listUploadFiles(), []);
    });

    it("refuses to delete files outside UPLOAD_DIR via cleanupFile", async () => {
        await assert.rejects(
            () => cleanupFile(path.resolve(UPLOAD_DIR, "..", "package.json")),
            /outside the upload directory/i
        );
    });
});
