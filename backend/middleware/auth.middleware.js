const { verifyAccessToken } = require("../services/jwt.service");

function extractBearerToken(authorizationHeader) {
    if (typeof authorizationHeader !== "string") {
        return null;
    }

    const parts = authorizationHeader.trim().split(/\s+/);
    if (parts.length !== 2) {
        return null;
    }

    const [scheme, token] = parts;
    if (scheme.toLowerCase() !== "bearer" || !token) {
        return null;
    }

    return token;
}

function hasScope(authContext, requiredScope) {
    if (!authContext || !Array.isArray(authContext.scopes)) {
        return false;
    }
    return authContext.scopes.includes(requiredScope);
}

function requireAuth(requiredScopes = [], options = {}) {
    const normalizedRequired = Array.isArray(requiredScopes)
        ? requiredScopes
        : [requiredScopes].filter(Boolean);

    return function authMiddleware(req, res, next) {
        const authHeader = req.get("authorization");
        const token = extractBearerToken(authHeader);

        if (!token) {
            const err = new Error(
                "Authentication required. Provide a valid Bearer token."
            );
            err.status = 401;
            err.code = "AUTH_REQUIRED";
            return next(err);
        }

        try {
            const verified = verifyAccessToken(token, options);

            const missingScope = normalizedRequired.find(
                (scope) => !verified.scopes.includes(scope)
            );
            if (missingScope) {
                const err = new Error(
                    "Insufficient permissions to access this endpoint."
                );
                err.status = 403;
                err.code = "INSUFFICIENT_SCOPE";
                return next(err);
            }

            req.auth = verified;
            return next();
        } catch (err) {
            return next(err);
        }
    };
}

module.exports = {
    extractBearerToken,
    hasScope,
    requireAuth
};
