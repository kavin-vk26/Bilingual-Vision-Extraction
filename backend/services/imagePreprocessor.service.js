const fs = require("fs");
const sharp = require("sharp");
const { IMAGE_MAX_DIMENSION, IMAGE_MAX_PIXELS } = require("../config/env");

const SUPPORTED_IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/png"]);
const LOW_LIGHT_MEAN_THRESHOLD = 110;
const VERY_LOW_LIGHT_MEAN_THRESHOLD = 70;
const LOW_CONTRAST_STDEV_THRESHOLD = 28;
const NEAR_WHITE_MEAN_THRESHOLD = 235;

function createProcessingError(message, status = 400) {
    const err = new Error(message);
    err.status = status;
    return err;
}

function getEffectiveDimensions(metadata) {
    const width = metadata.width || 0;
    const height = metadata.height || 0;
    // EXIF orientations 5-8 swap width and height after auto-rotation
    const swapsAxes = metadata.orientation >= 5 && metadata.orientation <= 8;
    return swapsAxes
        ? { width: height, height: width }
        : { width, height };
}

function analyzeLighting(stats) {
    const rgbChannels = (stats.channels || []).slice(0, 3);
    if (rgbChannels.length === 0) {
        return { meanBrightness: 128, contrastSpread: 50 };
    }

    const meanBrightness =
        rgbChannels.reduce((sum, ch) => sum + ch.mean, 0) / rgbChannels.length;
    const contrastSpread =
        rgbChannels.reduce((sum, ch) => sum + ch.stdev, 0) / rgbChannels.length;

    return {
        meanBrightness: Number(meanBrightness.toFixed(1)),
        contrastSpread: Number(contrastSpread.toFixed(1))
    };
}

function mapSharpError(err) {
    const rawMessage = String(err?.message || "").toLowerCase();

    if (rawMessage.includes("pixel limit") || rawMessage.includes("exceeds pixel")) {
        return createProcessingError(
            "Image dimensions exceed the maximum allowed limit for safe processing.",
            400
        );
    }

    return createProcessingError(
        "Unable to process image. The file may be corrupted or unreadable.",
        400
    );
}

async function preprocessImageBuffer(inputBuffer, mimeType, options = {}) {
    if (!Buffer.isBuffer(inputBuffer) || inputBuffer.length === 0) {
        throw createProcessingError("Empty or invalid image buffer.", 400);
    }

    const normalizedMime = String(mimeType || "").toLowerCase().trim();
    if (!SUPPORTED_IMAGE_MIME_TYPES.has(normalizedMime)) {
        throw createProcessingError("Unsupported image type for preprocessing.", 415);
    }

    const maxDimension = options.maxDimension || IMAGE_MAX_DIMENSION;
    const maxPixels = options.maxPixels || IMAGE_MAX_PIXELS;
    const sharpOptions = {
        limitInputPixels: maxPixels,
        failOn: "error"
    };

    try {
        const metadata = await sharp(inputBuffer, sharpOptions).metadata();

        if (!metadata.width || !metadata.height) {
            throw createProcessingError("Unable to read image dimensions.", 400);
        }

        if (metadata.width * metadata.height > maxPixels) {
            throw createProcessingError(
                "Image dimensions exceed the maximum allowed limit for safe processing.",
                400
            );
        }

        const expectedFormat = normalizedMime === "image/png" ? "png" : "jpeg";
        if (metadata.format !== expectedFormat) {
            throw createProcessingError(
                "Image format does not match the declared file type.",
                400
            );
        }

        const stats = await sharp(inputBuffer, sharpOptions).stats();
        const lighting = analyzeLighting(stats);
        const effective = getEffectiveDimensions(metadata);

        const operations = [];
        let pipeline = sharp(inputBuffer, sharpOptions);

        // 1. Auto-orient using EXIF metadata (no-op if orientation is normal/absent)
        pipeline = pipeline.rotate();
        if (metadata.orientation && metadata.orientation > 1) {
            operations.push("exif_auto_rotate");
        }

        // 2. Resize oversized images while preserving aspect ratio (never upscale)
        const needsResize =
            effective.width > maxDimension || effective.height > maxDimension;
        if (needsResize) {
            pipeline = pipeline.resize({
                width: maxDimension,
                height: maxDimension,
                fit: "inside",
                withoutEnlargement: true
            });
            operations.push("resize_aspect_preserved");
        }

        // 3. Conservative adaptive brightness/contrast enhancement
        const isLowLight = lighting.meanBrightness < LOW_LIGHT_MEAN_THRESHOLD;
        const isLowContrast =
            !isLowLight &&
            lighting.contrastSpread < LOW_CONTRAST_STDEV_THRESHOLD &&
            lighting.meanBrightness <= NEAR_WHITE_MEAN_THRESHOLD;

        if (isLowLight) {
            const brightnessBoost =
                lighting.meanBrightness < VERY_LOW_LIGHT_MEAN_THRESHOLD ? 1.25 : 1.15;
            pipeline = pipeline
                .modulate({ brightness: brightnessBoost })
                .normalize()
                .sharpen({ sigma: 0.8 });
            operations.push("low_light_brightness_lift", "contrast_normalize", "mild_sharpen");
        } else if (isLowContrast) {
            pipeline = pipeline.normalize().sharpen({ sigma: 0.7 });
            operations.push("contrast_normalize", "mild_sharpen");
        } else if (needsResize) {
            // Subtle sharpening restores crispness to small Arabic/English text after downscaling
            pipeline = pipeline.sharpen({ sigma: 0.5 });
            operations.push("downscale_mild_sharpen");
        }

        // 4. Encode output buffer preserving high text legibility
        if (normalizedMime === "image/png") {
            pipeline = pipeline.png({ compressionLevel: 6 });
        } else {
            pipeline = pipeline.jpeg({ quality: 90, mozjpeg: true });
        }

        const { data: outputBuffer, info } = await pipeline.toBuffer({
            resolveWithObject: true
        });

        return {
            buffer: outputBuffer,
            mimeType: normalizedMime,
            preprocessing: {
                applied: true,
                skipped: false,
                originalWidth: effective.width,
                originalHeight: effective.height,
                processedWidth: info.width,
                processedHeight: info.height,
                originalSizeBytes: inputBuffer.length,
                processedSizeBytes: outputBuffer.length,
                meanBrightness: lighting.meanBrightness,
                contrastSpread: lighting.contrastSpread,
                operations
            }
        };
    } catch (err) {
        if (Number.isInteger(err.status)) {
            throw err;
        }
        throw mapSharpError(err);
    }
}

async function preprocessDocument(filePath, mimeType, options = {}) {
    const normalizedMime = String(mimeType || "").toLowerCase().trim();
    const inputBuffer = await fs.promises.readFile(filePath);

    if (normalizedMime === "application/pdf") {
        return {
            buffer: inputBuffer,
            mimeType: "application/pdf",
            preprocessing: {
                applied: false,
                skipped: true,
                reason: "PDF passed through without rasterization",
                originalSizeBytes: inputBuffer.length,
                processedSizeBytes: inputBuffer.length,
                operations: []
            }
        };
    }

    return preprocessImageBuffer(inputBuffer, normalizedMime, options);
}

module.exports = {
    preprocessImageBuffer,
    preprocessDocument
};
