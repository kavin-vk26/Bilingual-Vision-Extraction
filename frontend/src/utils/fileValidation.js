import {
    ALLOWED_EXTENSIONS,
    ALLOWED_MIME_TO_EXTENSIONS,
    EXTENSION_TO_MIME,
    FILE_TYPE_INFO,
    MAX_FILE_SIZE_BYTES,
    MAX_FILE_SIZE_MB
} from "../constants/uploadConfig.js";

export function getFileExtension(filename) {
    const name = String(filename || "").trim();
    const lastDotIndex = name.lastIndexOf(".");
    if (lastDotIndex <= 0 || lastDotIndex === name.length - 1) {
        return "";
    }
    return name.slice(lastDotIndex).toLowerCase();
}

export function formatFileSize(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) {
        return "0 B";
    }
    if (bytes < 1024) {
        return `${bytes} B`;
    }
    const kb = bytes / 1024;
    if (kb < 1024) {
        return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
    }
    const mb = kb / 1024;
    return `${mb.toFixed(2)} MB`;
}

export function getFileTypeInfo(file) {
    const mime = String(file?.type || "").toLowerCase().trim();
    const resolvedMime = mime || EXTENSION_TO_MIME[getFileExtension(file?.name)] || "";

    if (FILE_TYPE_INFO[resolvedMime]) {
        return FILE_TYPE_INFO[resolvedMime];
    }

    return {
        badge: "DOC",
        label: resolvedMime || "Unknown file type"
    };
}

export function getPreviewKind(file) {
    if (!file) {
        return "none";
    }

    const mime = String(file.type || "").toLowerCase().trim();
    const resolvedMime = mime || EXTENSION_TO_MIME[getFileExtension(file.name)] || "";

    if (resolvedMime === "image/jpeg" || resolvedMime === "image/png") {
        return "image";
    }

    if (resolvedMime === "application/pdf") {
        return "pdf";
    }

    return "unsupported";
}

export function validateSelectedFile(file) {
    if (!file) {
        return {
            valid: false,
            error: "No file selected. Please choose a PDF, JPG, JPEG, or PNG document."
        };
    }

    const extension = getFileExtension(file.name);
    const mimeType = String(file.type || "").toLowerCase().trim();

    if (mimeType) {
        const allowedExtensions = ALLOWED_MIME_TO_EXTENSIONS[mimeType];
        if (!allowedExtensions) {
            return {
                valid: false,
                error: "Unsupported file type. Only PDF, JPG, JPEG, and PNG files are allowed."
            };
        }
        if (!allowedExtensions.includes(extension)) {
            return {
                valid: false,
                error: "File extension does not match the file's MIME type."
            };
        }
    } else if (!ALLOWED_EXTENSIONS.includes(extension)) {
        return {
            valid: false,
            error: "Unsupported file type. Only PDF, JPG, JPEG, and PNG files are allowed."
        };
    }

    if (file.size === 0) {
        return {
            valid: false,
            error: "The selected file is empty (0 bytes). Please choose a valid document."
        };
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
        return {
            valid: false,
            error: `File exceeds the ${MAX_FILE_SIZE_MB} MB limit (${formatFileSize(file.size)}). Please choose a smaller file.`
        };
    }

    return {
        valid: true,
        file,
        error: ""
    };
}

export function validateFileList(fileList) {
    if (!fileList || fileList.length === 0) {
        return {
            valid: false,
            error: "No file selected. Please choose a PDF, JPG, JPEG, or PNG document."
        };
    }

    if (fileList.length > 1) {
        return {
            valid: false,
            error: "Please upload one document at a time."
        };
    }

    return validateSelectedFile(fileList[0]);
}
