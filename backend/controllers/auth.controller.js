const { issueAccessToken } = require("../services/jwt.service");
const {
    getDefaultCredentialVerifier
} = require("../services/authCredentials.service");

function createTokenHandler({
    credentialVerifier,
    tokenOptions = {}
} = {}) {
    return function handleIssueToken(req, res, next) {
        res.set("Cache-Control", "no-store");
        res.set("Pragma", "no-cache");

        const body = req.body;
        const username = typeof body?.username === "string" ? body.username.trim() : "";
        const password = typeof body?.password === "string" ? body.password : "";

        if (!username || !password) {
            const err = new Error("Username and password are required.");
            err.status = 400;
            err.code = "MISSING_CREDENTIALS";
            return next(err);
        }

        try {
            const verifier = credentialVerifier || getDefaultCredentialVerifier();
            const authenticated = verifier.verify(username, password);

            if (!authenticated) {
                const err = new Error("Invalid username or password.");
                err.status = 401;
                err.code = "INVALID_CREDENTIALS";
                return next(err);
            }

            const issued = issueAccessToken(authenticated, tokenOptions);

            return res.status(200).json({
                success: true,
                token: issued.token,
                tokenType: issued.tokenType,
                expiresIn: issued.expiresIn,
                expiresAt: issued.expiresAt,
                role: issued.role,
                scopes: issued.scopes
            });
        } catch (err) {
            return next(err);
        }
    };
}

const handleIssueToken = createTokenHandler();

module.exports = {
    createTokenHandler,
    handleIssueToken
};
