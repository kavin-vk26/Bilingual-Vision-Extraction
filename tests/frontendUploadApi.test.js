const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");

const app = require("../backend/app");
const { UPLOAD_DIR, MAX_FILE_SIZE_BYTES } = require("../backend/config/env");

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png)$/i;

const SAMPLE_BUFFERS = {
    pdf: Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n"),
    png: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]),
    jpeg: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]),
    docx: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00])
};

function snapshotUploadDir() {
    if (!fs.existsSync(UPLOAD_DIR)) {
        return new Set();
    }
    return new Set(fs.readdirSync(UPLOAD_DIR));
}

function getNewUploadFiles(beforeSnapshot) {
    const afterFiles = snapshotUploadDir();
    return [...afterFiles].filter((name) => !beforeSnapshot.has(name));
}

describe("Frontend uploadDocument() -> Express POST /api/v1/upload integration", () => {
    let server;
    let baseUrl;
    let uploadApi;

    before(async () => {
        uploadApi = await import("../frontend/src/services/uploadApi.js");
        server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
    });

    after(async () => {
        await new Promise((resolve) => server.close(resolve));
    });

    it("sends FormData under the 'document' field without manually setting Content-Type", async () => {
        let capturedUrl = "";
        let capturedOptions = null;

        const fakeFetch = async (url, options) => {
            capturedUrl = url;
            capturedOptions = options;
            return {
                ok: true,
                status: 200,
                async json() {
                    return {
                        success: true,
                        message: "Document uploaded and validated successfully",
                        data: { storedFilename: "abc.pdf", tempFileCleanedUp: true }
                    };
                }
            };
        };

        const file = new File([SAMPLE_BUFFERS.pdf], "contract.pdf", {
            type: "application/pdf"
        });

        await uploadApi.uploadDocument(file, {
            baseUrl: "http://localhost:5000/",
            fetchImpl: fakeFetch
        });

        assert.equal(capturedUrl, "http://localhost:5000/api/v1/upload");
        assert.equal(capturedOptions.method, "POST");
        assert.equal(capturedOptions.headers, undefined);
        assert.ok(capturedOptions.body instanceof FormData);
        assert.equal(capturedOptions.body.get("document").name, "contract.pdf");
    });

    it("uploads a valid PDF and leaves no newly created temp files", async () => {
        const beforeFiles = snapshotUploadDir();
        const file = new File([SAMPLE_BUFFERS.pdf], "ajman-contract.pdf", {
            type: "application/pdf"
        });

        const result = await uploadApi.uploadDocument(file, { baseUrl });

        assert.equal(result.success, true);
        assert.match(result.data.storedFilename, UUID_REGEX);
        assert.equal(result.data.mimeType, "application/pdf");
        assert.equal(result.data.tempFileCleanedUp, true);
        assert.deepEqual(getNewUploadFiles(beforeFiles), []);
    });

    it("uploads a valid JPG and leaves no newly created temp files", async () => {
        const beforeFiles = snapshotUploadDir();
        const file = new File([SAMPLE_BUFFERS.jpeg], "lease-scan.jpg", {
            type: "image/jpeg"
        });

        const result = await uploadApi.uploadDocument(file, { baseUrl });

        assert.equal(result.success, true);
        assert.match(result.data.storedFilename, UUID_REGEX);
        assert.equal(result.data.mimeType, "image/jpeg");
        assert.equal(result.data.tempFileCleanedUp, true);
        assert.deepEqual(getNewUploadFiles(beforeFiles), []);
    });

    it("uploads a valid PNG and leaves no newly created temp files", async () => {
        const beforeFiles = snapshotUploadDir();
        const file = new File([SAMPLE_BUFFERS.png], "lease-page.png", {
            type: "image/png"
        });

        const result = await uploadApi.uploadDocument(file, { baseUrl });

        assert.equal(result.success, true);
        assert.match(result.data.storedFilename, UUID_REGEX);
        assert.equal(result.data.mimeType, "image/png");
        assert.equal(result.data.tempFileCleanedUp, true);
        assert.deepEqual(getNewUploadFiles(beforeFiles), []);
    });

    it("rejects an unsupported DOCX file with backend 415 error and leaves no new temp files", async () => {
        const beforeFiles = snapshotUploadDir();
        const file = new File([SAMPLE_BUFFERS.docx], "contract.docx", {
            type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        });

        await assert.rejects(
            () => uploadApi.uploadDocument(file, { baseUrl }),
            (err) => {
                assert.equal(err.status, 415);
                assert.match(err.message, /Unsupported file type/i);
                return true;
            }
        );

        assert.deepEqual(getNewUploadFiles(beforeFiles), []);
    });

    it("rejects an oversized (> 5 MB) file with backend 413 error and leaves no new temp files", async () => {
        const beforeFiles = snapshotUploadDir();
        const hugeBuffer = Buffer.concat([
            SAMPLE_BUFFERS.pdf,
            Buffer.alloc(MAX_FILE_SIZE_BYTES + 1024, 0x41)
        ]);
        const file = new File([hugeBuffer], "oversized.pdf", {
            type: "application/pdf"
        });

        await assert.rejects(
            () => uploadApi.uploadDocument(file, { baseUrl }),
            (err) => {
                assert.equal(err.status, 413);
                assert.match(err.message, /maximum allowed size of 5 MB/i);
                return true;
            }
        );

        assert.deepEqual(getNewUploadFiles(beforeFiles), []);
    });

    it("rejects a spoofed PDF with backend 400 error and cleans up the new temp file", async () => {
        const beforeFiles = snapshotUploadDir();
        const file = new File([Buffer.from("not a real pdf")], "spoofed.pdf", {
            type: "application/pdf"
        });

        await assert.rejects(
            () => uploadApi.uploadDocument(file, { baseUrl }),
            (err) => {
                assert.equal(err.status, 400);
                assert.match(err.message, /does not match the declared file type/i);
                return true;
            }
        );

        assert.deepEqual(getNewUploadFiles(beforeFiles), []);
    });

    it("returns a clear network error message when the backend server is unreachable", async () => {
        const file = new File([SAMPLE_BUFFERS.pdf], "contract.pdf", {
            type: "application/pdf"
        });

        await assert.rejects(
            () =>
                uploadApi.uploadDocument(file, {
                    baseUrl,
                    fetchImpl: async () => {
                        throw new TypeError("fetch failed");
                    }
                }),
            (err) => {
                assert.equal(err.isNetworkError, true);
                assert.match(err.message, /Unable to reach the upload server/i);
                return true;
            }
        );
    });
});
