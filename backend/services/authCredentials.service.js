const crypto = require("crypto");
const { REVIEWER_SCOPES, SERVICE_SCOPES } = require("./jwt.service");

const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_OPTIONS = Object.freeze({ N: 16384, r: 8, p: 1 });
const SALT_BYTES = 16;

// SHA-256 is NOT a password-hashing algorithm. It is used here strictly to
// normalize arbitrary-length usernames into equal 32-byte buffers so
// crypto.timingSafeEqual can compare different-length usernames safely.
function timingSafeEqualString(a, b) {
    const digestA = crypto.createHash("sha256").update(String(a), "utf8").digest();
    const digestB = crypto.createHash("sha256").update(String(b), "utf8").digest();
    return crypto.timingSafeEqual(digestA, digestB);
}

function derivePasswordRecord(password) {
    const salt = crypto.randomBytes(SALT_BYTES);
    const derivedKey = crypto.scryptSync(
        String(password),
        salt,
        SCRYPT_KEY_LENGTH,
        SCRYPT_OPTIONS
    );
    return { salt, derivedKey };
}

function verifyScryptPassword(candidatePassword, record) {
    const candidateKey = crypto.scryptSync(
        String(candidatePassword),
        record.salt,
        SCRYPT_KEY_LENGTH,
        SCRYPT_OPTIONS
    );
    return crypto.timingSafeEqual(candidateKey, record.derivedKey);
}

function createCredentialVerifier(envSource = process.env) {
    const accounts = [];

    const demoUsername = String(envSource.AUTH_USERNAME || "").trim();
    const demoPassword = String(envSource.AUTH_PASSWORD || "").trim();
    if (demoUsername && demoPassword) {
        accounts.push({
            username: demoUsername,
            role: "reviewer",
            scopes: [...REVIEWER_SCOPES],
            passwordRecord: derivePasswordRecord(demoPassword)
        });
    }

    const serviceUsername = String(envSource.AUTH_SERVICE_USERNAME || "").trim();
    const servicePassword = String(envSource.AUTH_SERVICE_PASSWORD || "").trim();
    if (serviceUsername && servicePassword && serviceUsername !== demoUsername) {
        accounts.push({
            username: serviceUsername,
            role: "service",
            scopes: [...SERVICE_SCOPES],
            passwordRecord: derivePasswordRecord(servicePassword)
        });
    }

    // Dummy scrypt record ensures failed unknown-username logins perform the same
    // memory-hard scrypt work to reduce username enumeration timing side channels.
    const dummyRecord = derivePasswordRecord(crypto.randomBytes(32).toString("hex"));

    return {
        accountCount: accounts.length,
        hasServiceAccount: accounts.some((acc) => acc.role === "service"),
        verify(username, password) {
            if (
                typeof username !== "string" ||
                typeof password !== "string" ||
                !username.trim() ||
                !password
            ) {
                verifyScryptPassword(String(password || ""), dummyRecord);
                return null;
            }

            const normalizedUser = username.trim();
            let matchedAccount = null;

            for (const account of accounts) {
                if (timingSafeEqualString(normalizedUser, account.username)) {
                    matchedAccount = account;
                }
            }

            if (!matchedAccount) {
                verifyScryptPassword(password, dummyRecord);
                return null;
            }

            const passwordValid = verifyScryptPassword(
                password,
                matchedAccount.passwordRecord
            );

            if (!passwordValid) {
                return null;
            }

            return {
                subject: matchedAccount.username,
                role: matchedAccount.role,
                scopes: [...matchedAccount.scopes]
            };
        }
    };
}

let defaultVerifier = null;

function initializeDefaultCredentialVerifier(envSource = process.env) {
    defaultVerifier = createCredentialVerifier(envSource);
    return defaultVerifier;
}

function getDefaultCredentialVerifier() {
    if (!defaultVerifier) {
        defaultVerifier = createCredentialVerifier(process.env);
    }
    return defaultVerifier;
}

module.exports = {
    timingSafeEqualString,
    createCredentialVerifier,
    initializeDefaultCredentialVerifier,
    getDefaultCredentialVerifier
};
