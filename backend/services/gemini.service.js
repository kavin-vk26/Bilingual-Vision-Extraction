const { GoogleGenAI } = require("@google/genai");
const {
    GEMINI_API_KEY,
    GEMINI_MODEL,
    GEMINI_TIMEOUT_MS
} = require("../config/env");

const SUPPORTED_VISION_MIME_TYPES = new Set([
    "image/png",
    "image/jpeg",
    "application/pdf"
]);

const DEFAULT_ANALYSIS_PROMPT = [
    "You are a bilingual Arabic and English tenancy contract document analyst.",
    "Inspect the attached document and briefly summarize the visible contract details",
    "in both English and Arabic (such as contract number, landlord, tenant, property address, rent, and lease dates).",
    "Do not invent information that is not visibly present in the document."
].join(" ");

function createGeminiError(message, status, code) {
    const err = new Error(message);
    err.status = status;
    err.code = code;
    err.isGeminiError = true;
    return err;
}

function resolveApiKey(overrideApiKey) {
    const key =
        overrideApiKey !== undefined
            ? String(overrideApiKey).trim()
            : String(process.env.GEMINI_API_KEY || GEMINI_API_KEY || "").trim();

    if (!key || key === "your_gemini_api_key_here") {
        throw createGeminiError(
            "Gemini AI service is not configured on the server.",
            503,
            "GEMINI_NOT_CONFIGURED"
        );
    }

    return key;
}

function buildDocumentParts(buffer, mimeType, prompt) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        throw createGeminiError(
            "Document buffer is empty or invalid.",
            400,
            "INVALID_DOCUMENT_BUFFER"
        );
    }

    const normalizedMime = String(mimeType || "").toLowerCase().trim();
    if (!SUPPORTED_VISION_MIME_TYPES.has(normalizedMime)) {
        throw createGeminiError(
            "Unsupported document MIME type for Gemini Vision. Supported types: PNG, JPEG, PDF.",
            415,
            "UNSUPPORTED_VISION_MIME"
        );
    }

    return [
        {
            inlineData: {
                mimeType: normalizedMime,
                data: buffer.toString("base64")
            }
        },
        {
            text: String(prompt || DEFAULT_ANALYSIS_PROMPT)
        }
    ];
}

function extractResponseText(response) {
    if (!response || typeof response !== "object") {
        return "";
    }

    if (typeof response.text === "string" && response.text.trim()) {
        return response.text.trim();
    }

    const parts = response.candidates?.[0]?.content?.parts;
    if (Array.isArray(parts)) {
        const joined = parts
            .filter((part) => typeof part?.text === "string")
            .map((part) => part.text)
            .join("\n")
            .trim();
        if (joined) {
            return joined;
        }
    }

    return "";
}

function extractUsageMetadata(response) {
    const usage = response?.usageMetadata;
    if (!usage || typeof usage !== "object") {
        return null;
    }

    return {
        promptTokenCount: usage.promptTokenCount ?? null,
        candidatesTokenCount: usage.candidatesTokenCount ?? null,
        totalTokenCount: usage.totalTokenCount ?? null
    };
}

function mapGeminiError(err) {
    if (err?.isGeminiError) {
        return err;
    }

    const status = Number(err?.status || err?.statusCode || err?.code);
    const rawMsg = String(err?.message || "").toLowerCase();
    const errCode = String(err?.code || err?.cause?.code || "").toUpperCase();

    if (
        errCode === "GEMINI_TIMEOUT" ||
        errCode === "UND_ERR_HEADERS_TIMEOUT" ||
        errCode === "ETIMEDOUT" ||
        err?.name === "AbortError" ||
        rawMsg.includes("timed out") ||
        rawMsg.includes("timeout")
    ) {
        return createGeminiError(
            "AI document analysis timed out. Please try again.",
            504,
            "GEMINI_TIMEOUT"
        );
    }

    if (
        status === 401 ||
        status === 403 ||
        rawMsg.includes("api key") ||
        rawMsg.includes("api_key_invalid") ||
        rawMsg.includes("unauthenticated") ||
        rawMsg.includes("permission_denied") ||
        rawMsg.includes("permission denied")
    ) {
        return createGeminiError(
            "AI service authentication failed. Please verify the server Gemini API key.",
            502,
            "GEMINI_AUTH_ERROR"
        );
    }

    if (
        status === 429 ||
        rawMsg.includes("quota") ||
        rawMsg.includes("rate limit") ||
        rawMsg.includes("resource_exhausted")
    ) {
        return createGeminiError(
            "AI service rate limit or quota exceeded. Please try again later.",
            429,
            "GEMINI_QUOTA_EXCEEDED"
        );
    }

    if (
        status === 404 ||
        status === 503 ||
        rawMsg.includes("not found") ||
        rawMsg.includes("not_found") ||
        rawMsg.includes("unavailable") ||
        rawMsg.includes("overloaded")
    ) {
        return createGeminiError(
            "Configured AI model is currently unavailable.",
            503,
            "GEMINI_MODEL_UNAVAILABLE"
        );
    }

    if (status === 400 || rawMsg.includes("invalid_argument")) {
        return createGeminiError(
            "The uploaded document could not be processed by the AI service.",
            400,
            "GEMINI_INVALID_REQUEST"
        );
    }

    return createGeminiError(
        "Unable to reach the AI service. Please try again.",
        502,
        "GEMINI_UPSTREAM_ERROR"
    );
}

async function runWithTimeout(promiseFactory, timeoutMs) {
    const controller = new AbortController();
    let timerId;

    const timeoutPromise = new Promise((_, reject) => {
        timerId = setTimeout(() => {
            controller.abort();
            reject(
                createGeminiError(
                    "AI document analysis timed out. Please try again.",
                    504,
                    "GEMINI_TIMEOUT"
                )
            );
        }, timeoutMs);
    });

    try {
        return await Promise.race([promiseFactory(controller.signal), timeoutPromise]);
    } finally {
        clearTimeout(timerId);
    }
}

function createGeminiClient({ apiKey, timeoutMs }) {
    return new GoogleGenAI({
        apiKey,
        httpOptions: {
            timeout: timeoutMs
        }
    });
}

async function analyzeDocumentWithGemini({
    buffer,
    mimeType,
    prompt = DEFAULT_ANALYSIS_PROMPT,
    model = process.env.GEMINI_MODEL || GEMINI_MODEL,
    timeoutMs = GEMINI_TIMEOUT_MS,
    config = {},
    apiKey,
    client
}) {
    const parts = buildDocumentParts(buffer, mimeType, prompt);
    const resolvedModel = String(model || GEMINI_MODEL).trim();
    const resolvedTimeoutMs =
        Number.isInteger(timeoutMs) && timeoutMs > 0 ? timeoutMs : GEMINI_TIMEOUT_MS;

    const aiClient =
        client ||
        createGeminiClient({
            apiKey: resolveApiKey(apiKey),
            timeoutMs: resolvedTimeoutMs
        });

    const startTime = Date.now();

    try {
        const response = await runWithTimeout(
            (abortSignal) =>
                aiClient.models.generateContent({
                    model: resolvedModel,
                    contents: [
                        {
                            role: "user",
                            parts
                        }
                    ],
                    config: {
                        ...config,
                        abortSignal
                    }
                }),
            resolvedTimeoutMs
        );

        const text = extractResponseText(response);
        if (!text) {
            throw createGeminiError(
                "AI service returned an empty or unexpected response.",
                502,
                "GEMINI_EMPTY_RESPONSE"
            );
        }

        return {
            model: resolvedModel,
            mimeType: String(mimeType).toLowerCase().trim(),
            text,
            finishReason: response?.candidates?.[0]?.finishReason || null,
            usageMetadata: extractUsageMetadata(response),
            processingTimeMs: Date.now() - startTime
        };
    } catch (err) {
        throw mapGeminiError(err);
    }
}

module.exports = {
    SUPPORTED_VISION_MIME_TYPES,
    DEFAULT_ANALYSIS_PROMPT,
    buildDocumentParts,
    extractResponseText,
    mapGeminiError,
    analyzeDocumentWithGemini
};
