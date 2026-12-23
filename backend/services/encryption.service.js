const crypto = require("crypto");
const { ENCRYPTION_KEY, validateEncryptionKeyHex } = require("../config/env");

const ENCRYPTION_ALGORITHM = "aes-256-gcm";
const IV_LENGTH_BYTES = 12; // NIST SP 800-38D recommended 96-bit IV for GCM
const AUTH_TAG_LENGTH_BYTES = 16; // 128-bit authentication tag
const PAYLOAD_VERSION = 1;
const DEFAULT_AAD = "tenancy_contract:v1";

function createEncryptionError(message, status = 500, code = "ENCRYPTION_ERROR") {
    const err = new Error(message);
    err.status = status;
    err.code = code;
    return err;
}

function resolveKeyBuffer(overrideKeyHex) {
    const hexKey =
        overrideKeyHex !== undefined
            ? String(overrideKeyHex).trim()
            : String(process.env.ENCRYPTION_KEY || ENCRYPTION_KEY || "").trim();

    const check = validateEncryptionKeyHex(hexKey);
    if (!check.valid) {
        throw createEncryptionError(
            "Server encryption key is missing or invalid.",
            500,
            "INVALID_ENCRYPTION_KEY"
        );
    }

    return check.keyBuffer;
}

function encryptText(plaintext, options = {}) {
    if (typeof plaintext !== "string") {
        throw createEncryptionError(
            "Plaintext must be a UTF-8 string.",
            400,
            "INVALID_PLAINTEXT"
        );
    }

    const keyBuffer = resolveKeyBuffer(options.keyHex);
    const iv = crypto.randomBytes(IV_LENGTH_BYTES);
    const aad =
        options.aad !== undefined ? String(options.aad) : DEFAULT_AAD;

    const cipher = crypto.createCipheriv(ENCRYPTION_ALGORITHM, keyBuffer, iv, {
        authTagLength: AUTH_TAG_LENGTH_BYTES
    });

    if (aad) {
        cipher.setAAD(Buffer.from(aad, "utf8"));
    }

    const encryptedBuffer = Buffer.concat([
        cipher.update(plaintext, "utf8"),
        cipher.final()
    ]);
    const authTag = cipher.getAuthTag();

    return {
        encrypted: true,
        algorithm: ENCRYPTION_ALGORITHM,
        version: PAYLOAD_VERSION,
        iv: iv.toString("base64"),
        authTag: authTag.toString("base64"),
        ciphertext: encryptedBuffer.toString("base64"),
        aad
    };
}

function decryptText(envelope, options = {}) {
    if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)) {
        throw createEncryptionError(
            "Encrypted payload envelope is missing or malformed.",
            400,
            "INVALID_ENVELOPE"
        );
    }

    if (
        envelope.algorithm !== ENCRYPTION_ALGORITHM ||
        envelope.version !== PAYLOAD_VERSION ||
        typeof envelope.iv !== "string" ||
        typeof envelope.authTag !== "string" ||
        typeof envelope.ciphertext !== "string"
    ) {
        throw createEncryptionError(
            "Encrypted payload envelope has unsupported format or missing fields.",
            400,
            "INVALID_ENVELOPE"
        );
    }

    if (
        options.expectedAad !== undefined &&
        envelope.aad !== options.expectedAad
    ) {
        throw createEncryptionError(
            "Decryption failed: payload context (AAD) mismatch.",
            400,
            "DECRYPTION_AUTH_FAILED"
        );
    }

    const keyBuffer = resolveKeyBuffer(options.keyHex);
    const iv = Buffer.from(envelope.iv, "base64");
    const authTag = Buffer.from(envelope.authTag, "base64");
    const ciphertext = Buffer.from(envelope.ciphertext, "base64");

    if (iv.length !== IV_LENGTH_BYTES || authTag.length !== AUTH_TAG_LENGTH_BYTES) {
        throw createEncryptionError(
            "Encrypted payload IV or authentication tag has invalid length.",
            400,
            "INVALID_ENVELOPE"
        );
    }

    try {
        const decipher = crypto.createDecipheriv(ENCRYPTION_ALGORITHM, keyBuffer, iv, {
            authTagLength: AUTH_TAG_LENGTH_BYTES
        });

        if (envelope.aad) {
            decipher.setAAD(Buffer.from(String(envelope.aad), "utf8"));
        }

        decipher.setAuthTag(authTag);

        const decryptedBuffer = Buffer.concat([
            decipher.update(ciphertext),
            decipher.final()
        ]);

        return decryptedBuffer.toString("utf8");
    } catch {
        throw createEncryptionError(
            "Decryption failed: ciphertext integrity or key verification failed.",
            400,
            "DECRYPTION_AUTH_FAILED"
        );
    }
}

function encryptJson(data, options = {}) {
    if (data === undefined) {
        throw createEncryptionError(
            "Cannot encrypt undefined JSON payload.",
            400,
            "INVALID_PLAINTEXT"
        );
    }
    return encryptText(JSON.stringify(data), options);
}

function decryptJson(envelope, options = {}) {
    const plaintext = decryptText(envelope, options);
    try {
        return JSON.parse(plaintext);
    } catch {
        throw createEncryptionError(
            "Decrypted payload is not valid JSON.",
            400,
            "INVALID_DECRYPTED_JSON"
        );
    }
}

module.exports = {
    ENCRYPTION_ALGORITHM,
    IV_LENGTH_BYTES,
    AUTH_TAG_LENGTH_BYTES,
    PAYLOAD_VERSION,
    DEFAULT_AAD,
    encryptText,
    decryptText,
    encryptJson,
    decryptJson
};
