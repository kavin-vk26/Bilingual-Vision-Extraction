const fs = require("fs");
const path = require("path");
const { UPLOAD_DIR } = require("../config/env");

function isPathInsideDirectory(targetPath, baseDir) {
    const resolvedBase = path.resolve(baseDir);
    const resolvedTarget = path.resolve(targetPath);
    const relative = path.relative(resolvedBase, resolvedTarget);

    return Boolean(relative) && !relative.startsWith("..") && !path.isAbsolute(relative);
}

async function cleanupFile(filePath, baseDir = UPLOAD_DIR) {
    if (!filePath) {
        return { deleted: false, reason: "empty_path" };
    }

    const resolvedTarget = path.resolve(filePath);
    if (!isPathInsideDirectory(resolvedTarget, baseDir)) {
        throw new Error("Refusing to delete file outside the upload directory");
    }

    try {
        await fs.promises.unlink(resolvedTarget);
        return { deleted: true };
    } catch (err) {
        if (err.code === "ENOENT") {
            return { deleted: false, reason: "not_found" };
        }
        throw err;
    }
}

module.exports = {
    isPathInsideDirectory,
    cleanupFile
};
