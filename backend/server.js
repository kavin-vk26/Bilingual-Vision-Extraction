const { PORT, validateSecurityConfig } = require("./config/env");
const {
    initializeDefaultCredentialVerifier
} = require("./services/authCredentials.service");

// Fail fast at startup if required JWT, encryption, or auth configuration is missing/weak.
// Never prints secret values.
try {
    validateSecurityConfig(process.env);
    // Derive configured scrypt password hashes once at startup using random per-boot salts
    initializeDefaultCredentialVerifier(process.env);
} catch (err) {
    console.error(err.message);
    process.exit(1);
}

const app = require("./app");

const server = app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});

module.exports = server;
