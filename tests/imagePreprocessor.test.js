const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const sharp = require("sharp");

const {
    preprocessImageBuffer,
    preprocessDocument
} = require("../backend/services/imagePreprocessor.service");

async function createPatternImage({
    width,
    height,
    background,
    stripeColor,
    format = "png"
}) {
    const stripe = await sharp({
        create: {
            width: Math.floor(width * 0.7),
            height: Math.max(20, Math.floor(height * 0.2)),
            channels: 3,
            background: stripeColor
        }
    })
        .png()
        .toBuffer();

    const base = sharp({
        create: {
            width,
            height,
            channels: 3,
            background
        }
    }).composite([{ input: stripe, top: Math.floor(height * 0.35), left: Math.floor(width * 0.15) }]);

    return format === "jpeg" ? base.jpeg({ quality: 92 }).toBuffer() : base.png().toBuffer();
}

describe("Sharp imagePreprocessor service", () => {
    it("preserves clean normal images without unnecessary brightness/contrast distortion", async () => {
        const cleanPng = await createPatternImage({
            width: 1000,
            height: 700,
            background: { r: 245, g: 245, b: 245 },
            stripeColor: { r: 25, g: 25, b: 25 },
            format: "png"
        });

        const result = await preprocessImageBuffer(cleanPng, "image/png");
        const outMeta = await sharp(result.buffer).metadata();

        assert.ok(Buffer.isBuffer(result.buffer));
        assert.equal(result.mimeType, "image/png");
        assert.equal(result.preprocessing.applied, true);
        assert.equal(result.preprocessing.skipped, false);
        assert.equal(result.preprocessing.originalWidth, 1000);
        assert.equal(result.preprocessing.originalHeight, 700);
        assert.equal(result.preprocessing.processedWidth, 1000);
        assert.equal(result.preprocessing.processedHeight, 700);
        assert.equal(outMeta.width, 1000);
        assert.equal(outMeta.height, 700);
        assert.deepEqual(result.preprocessing.operations, []);
    });

    it("enhances low-light images conservatively and improves brightness", async () => {
        const lowLightJpg = await createPatternImage({
            width: 800,
            height: 600,
            background: { r: 58, g: 58, b: 58 },
            stripeColor: { r: 20, g: 20, b: 20 },
            format: "jpeg"
        });

        const result = await preprocessImageBuffer(lowLightJpg, "image/jpeg");
        const outStats = await sharp(result.buffer).stats();
        const outMean =
            (outStats.channels[0].mean +
                outStats.channels[1].mean +
                outStats.channels[2].mean) /
            3;

        assert.equal(result.mimeType, "image/jpeg");
        assert.ok(result.preprocessing.operations.includes("low_light_brightness_lift"));
        assert.ok(result.preprocessing.operations.includes("contrast_normalize"));
        assert.ok(result.preprocessing.operations.includes("mild_sharpen"));
        assert.ok(
            outMean > result.preprocessing.meanBrightness,
            `Expected brightness to increase (${outMean} > ${result.preprocessing.meanBrightness})`
        );
    });

    it("normalizes low-contrast washed-out scans", async () => {
        const lowContrastPng = await createPatternImage({
            width: 700,
            height: 500,
            background: { r: 165, g: 165, b: 165 },
            stripeColor: { r: 138, g: 138, b: 138 },
            format: "png"
        });

        const result = await preprocessImageBuffer(lowContrastPng, "image/png");

        assert.ok(result.preprocessing.operations.includes("contrast_normalize"));
        assert.ok(result.preprocessing.operations.includes("mild_sharpen"));
        assert.ok(!result.preprocessing.operations.includes("low_light_brightness_lift"));
    });

    it("handles EXIF-rotated and slightly skewed images safely", async () => {
        // 1. EXIF Orientation 6 (90 deg clockwise camera photo)
        const rotatedJpg = await sharp({
            create: {
                width: 600,
                height: 400,
                channels: 3,
                background: { r: 240, g: 240, b: 240 }
            }
        })
            .withMetadata({ orientation: 6 })
            .jpeg()
            .toBuffer();

        const rotatedRes = await preprocessImageBuffer(rotatedJpg, "image/jpeg");
        assert.ok(rotatedRes.preprocessing.operations.includes("exif_auto_rotate"));
        assert.equal(rotatedRes.preprocessing.processedWidth, 400);
        assert.equal(rotatedRes.preprocessing.processedHeight, 600);

        // 2. Slightly skewed scan (3 degree tilt)
        const skewedPng = await sharp(
            await createPatternImage({
                width: 900,
                height: 600,
                background: { r: 242, g: 242, b: 242 },
                stripeColor: { r: 30, g: 30, b: 30 },
                format: "png"
            })
        )
            .rotate(3, { background: { r: 230, g: 230, b: 230 } })
            .png()
            .toBuffer();

        const skewedRes = await preprocessImageBuffer(skewedPng, "image/png");
        const skewedMeta = await sharp(skewedRes.buffer).metadata();
        assert.equal(skewedRes.preprocessing.applied, true);
        assert.ok(skewedMeta.width > 0 && skewedMeta.height > 0);
    });

    it("resizes large images within the 5 MB upload limit while preserving aspect ratio", async () => {
        const largeJpg = await createPatternImage({
            width: 3600,
            height: 2400,
            background: { r: 245, g: 245, b: 245 },
            stripeColor: { r: 30, g: 30, b: 30 },
            format: "jpeg"
        });

        assert.ok(largeJpg.length < 5 * 1024 * 1024, "Test fixture should stay under 5 MB");

        const result = await preprocessImageBuffer(largeJpg, "image/jpeg");

        assert.equal(result.preprocessing.originalWidth, 3600);
        assert.equal(result.preprocessing.originalHeight, 2400);
        assert.equal(result.preprocessing.processedWidth, 2048);
        assert.equal(result.preprocessing.processedHeight, 1365);
        assert.ok(result.preprocessing.operations.includes("resize_aspect_preserved"));
        assert.ok(result.preprocessing.operations.includes("downscale_mild_sharpen"));
    });

    it("rejects corrupted or truncated images safely with HTTP 400", async () => {
        const truncatedPng = Buffer.from([
            0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00
        ]);

        await assert.rejects(
            () => preprocessImageBuffer(truncatedPng, "image/png"),
            (err) => {
                assert.equal(err.status, 400);
                assert.match(err.message, /corrupted or unreadable/i);
                return true;
            }
        );
    });

    it("enforces pixel limits to guard against memory exhaustion / pixel bombs", async () => {
        const wideJpg = await sharp({
            create: {
                width: 2000,
                height: 2000,
                channels: 3,
                background: { r: 240, g: 240, b: 240 }
            }
        })
            .jpeg()
            .toBuffer();

        await assert.rejects(
            () => preprocessImageBuffer(wideJpg, "image/jpeg", { maxPixels: 1_000_000 }),
            (err) => {
                assert.equal(err.status, 400);
                assert.match(err.message, /dimensions exceed/i);
                return true;
            }
        );
    });

    it("passes PDF documents through without rasterization via preprocessDocument()", async () => {
        const tmpPdfPath = path.join(os.tmpdir(), `bve-pdf-test-${Date.now()}.pdf`);
        const rawPdf = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n");
        await fs.promises.writeFile(tmpPdfPath, rawPdf);

        try {
            const result = await preprocessDocument(tmpPdfPath, "application/pdf");
            assert.equal(result.mimeType, "application/pdf");
            assert.deepEqual(result.buffer, rawPdf);
            assert.equal(result.preprocessing.applied, false);
            assert.equal(result.preprocessing.skipped, true);
            assert.deepEqual(result.preprocessing.operations, []);
        } finally {
            await fs.promises.unlink(tmpPdfPath).catch(() => {});
        }
    });
});
