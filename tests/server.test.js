const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");

const app = require("../backend/app");
const errorHandler = require("../backend/middleware/errorHandler");

describe("Backend core server behavior", () => {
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

    it("returns 200 and JSON payload on GET /api/v1/health with Helmet headers", async () => {
        const res = await fetch(`${baseUrl}/api/v1/health`);
        const body = await res.json();

        assert.equal(res.status, 200);
        assert.equal(body.success, true);
        assert.equal(body.message, "Bilingual Vision Extraction API is running");
        assert.ok(Date.parse(body.timestamp));
        assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    });

    it("allows requests from an origin in ALLOWED_ORIGINS", async () => {
        const res = await fetch(`${baseUrl}/api/v1/health`, {
            headers: { Origin: "http://localhost:5000" }
        });

        assert.equal(res.status, 200);
        assert.equal(res.headers.get("access-control-allow-origin"), "http://localhost:5000");
    });

    it("allows requests from the Vite dev server origin (http://localhost:5173)", async () => {
        const res = await fetch(`${baseUrl}/api/v1/health`, {
            headers: { Origin: "http://localhost:5173" }
        });

        assert.equal(res.status, 200);
        assert.equal(res.headers.get("access-control-allow-origin"), "http://localhost:5173");
    });

    it("rejects requests from an origin not in ALLOWED_ORIGINS with 403 JSON", async () => {
        const res = await fetch(`${baseUrl}/api/v1/health`, {
            headers: { Origin: "https://untrusted.example.com" }
        });
        const body = await res.json();

        assert.equal(res.status, 403);
        assert.equal(body.success, false);
        assert.equal(body.message, "Origin not allowed by CORS");
        assert.equal(res.headers.get("access-control-allow-origin"), null);
    });

    it("rejects oversized JSON request bodies with 413 JSON", async () => {
        const oversizedPayload = JSON.stringify({ data: "a".repeat(120 * 1024) });
        const res = await fetch(`${baseUrl}/api/v1/health`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: oversizedPayload
        });
        const body = await res.json();

        assert.equal(res.status, 413);
        assert.equal(body.success, false);
        assert.equal(body.message, "Request payload too large");
    });

    it("returns a 404 JSON response for unknown routes", async () => {
        const res = await fetch(`${baseUrl}/api/v1/does-not-exist`);
        const body = await res.json();

        assert.equal(res.status, 404);
        assert.match(res.headers.get("content-type"), /application\/json/);
        assert.deepEqual(body, {
            success: false,
            message: "Route not found"
        });
    });
});

describe("Error handler production vs development behavior", () => {
    let errorServer;
    let errorBaseUrl;
    const originalNodeEnv = process.env.NODE_ENV;

    before(async () => {
        const testApp = express();
        testApp.get("/boom", () => {
            throw new Error("Sensitive database connection string leaked");
        });
        testApp.use(errorHandler);

        errorServer = http.createServer(testApp);
        await new Promise((resolve) => errorServer.listen(0, "127.0.0.1", resolve));
        const { port } = errorServer.address();
        errorBaseUrl = `http://127.0.0.1:${port}`;
    });

    after(async () => {
        process.env.NODE_ENV = originalNodeEnv;
        await new Promise((resolve) => errorServer.close(resolve));
    });

    it("hides internal 500 error details in production mode", async () => {
        process.env.NODE_ENV = "production";
        const res = await fetch(`${errorBaseUrl}/boom`);
        const body = await res.json();

        assert.equal(res.status, 500);
        assert.deepEqual(body, {
            success: false,
            message: "Internal server error"
        });
    });

    it("exposes error message for debugging in development mode", async () => {
        process.env.NODE_ENV = "development";
        const res = await fetch(`${errorBaseUrl}/boom`);
        const body = await res.json();

        assert.equal(res.status, 500);
        assert.deepEqual(body, {
            success: false,
            message: "Sensitive database connection string leaked"
        });
    });
});
