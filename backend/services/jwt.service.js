const jwt = require("jsonwebtoken");
const {
    JWT_SECRET,
    JWT_EXPIRES_IN,
    JWT_ISSUER,
    JWT_AUDIENCE,
    validateJwtSecret
} = require("../config/env");

const JWT_ALGORITHM = "HS256";

const SCOPES = Object.freeze({
    UPLOAD: "documents:upload",
    EXTRACT: "documents:extract",
    EXTRACT_ENCRYPTED: "documents:extract:encrypted"
});

const REVIEWER_SCOPES = Object.freeze([SCOPES.UPLOAD, SCOPES.EXTRACT]);
const SERVICE_SCOPES = Object.freeze([
    SCOPES.UPLOAD,
    SCOPES.EXTRACT,
    SCOPES.EXTRACT_ENCRYPTED
]);

function createAuthError(message, status = 401, code = "UNAUTHORIZED") {
    const err = new Error(message);
    err.status = status;
    err.code = code;
    return err;
}

function resolveJwtSecret(overrideSecret) {
    const secret =
        overrideSecret !== undefined
            ? String(overrideSecret).trim()
            : String(process.env.JWT_SECRET || JWT_SECRET || "").trim();

    const check = validateJwtSecret(secret);
    if (!check.valid) {
        throw createAuthError(
            "Authentication service is not properly configured on the server.",
            500,
            "JWT_CONFIG_INVALID"
        );
    }

    return secret;
}

function normalizeScopes(scopeClaim) {
    if (Array.isArray(scopeClaim)) {
        return scopeClaim
            .map((item) => String(item || "").trim())
            .filter(Boolean);
    }

    if (typeof scopeClaim === "string") {
        return scopeClaim
            .split(/\s+/)
            .map((item) => item.trim())
            .filter(Boolean);
    }

    return [];
}

function issueAccessToken(
    { subject, role = "reviewer", scopes = REVIEWER_SCOPES } = {},
    options = {}
) {
    const trimmedSubject = String(subject || "").trim();
    if (!trimmedSubject) {
        throw createAuthError("Token subject is required.", 400, "INVALID_SUBJECT");
    }

    const normalizedScopes = normalizeScopes(scopes);
    const secret = resolveJwtSecret(options.secret);
    const expiresIn = options.expiresIn || process.env.JWT_EXPIRES_IN || JWT_EXPIRES_IN;
    const issuer = options.issuer || process.env.JWT_ISSUER || JWT_ISSUER;
    const audience = options.audience || process.env.JWT_AUDIENCE || JWT_AUDIENCE;

    const token = jwt.sign(
        {
            role,
            scope: normalizedScopes.join(" ")
        },
        secret,
        {
            algorithm: JWT_ALGORITHM,
            subject: trimmedSubject,
            issuer,
            audience,
            expiresIn
        }
    );

    const decoded = jwt.decode(token);
    const expiresAt =
        decoded && typeof decoded.exp === "number"
            ? new Date(decoded.exp * 1000).toISOString()
            : null;

    return {
        token,
        tokenType: "Bearer",
        expiresIn,
        expiresAt,
        subject: trimmedSubject,
        role,
        scopes: normalizedScopes
    };
}

function verifyAccessToken(token, options = {}) {
    if (typeof token !== "string" || !token.trim()) {
        throw createAuthError(
            "Authentication token is missing or malformed.",
            401,
            "TOKEN_MISSING"
        );
    }

    const secret = resolveJwtSecret(options.secret);
    const issuer = options.issuer || process.env.JWT_ISSUER || JWT_ISSUER;
    const audience = options.audience || process.env.JWT_AUDIENCE || JWT_AUDIENCE;

    try {
        // Explicitly pin HS256 to prevent 'alg: none' and algorithm-confusion attacks
        const payload = jwt.verify(token.trim(), secret, {
            algorithms: [JWT_ALGORITHM],
            issuer,
            audience
        });

        if (!payload || typeof payload !== "object" || !payload.sub) {
            throw createAuthError(
                "Invalid authentication token.",
                401,
                "INVALID_TOKEN"
            );
        }

        return {
            subject: String(payload.sub),
            role: typeof payload.role === "string" ? payload.role : "reviewer",
            scopes: normalizeScopes(payload.scope),
            iat: payload.iat,
            exp: payload.exp,
            iss: payload.iss,
            aud: payload.aud
        };
    } catch (err) {
        if (err.code === "JWT_CONFIG_INVALID") {
            throw err;
        }

        if (err.name === "TokenExpiredError") {
            throw createAuthError(
                "Authentication token has expired. Please sign in again.",
                401,
                "TOKEN_EXPIRED"
            );
        }

        if (err.name === "NotBeforeError") {
            throw createAuthError(
                "Authentication token is not active yet.",
                401,
                "TOKEN_NOT_ACTIVE"
            );
        }

        throw createAuthError(
            "Invalid authentication token.",
            401,
            "INVALID_TOKEN"
        );
    }
}

module.exports = {
    JWT_ALGORITHM,
    SCOPES,
    REVIEWER_SCOPES,
    SERVICE_SCOPES,
    issueAccessToken,
    verifyAccessToken
};
