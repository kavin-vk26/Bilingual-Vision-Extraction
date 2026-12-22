export const MAX_FILE_SIZE_MB = 5;
export const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

export const ALLOWED_MIME_TO_EXTENSIONS = Object.freeze({
    "application/pdf": [".pdf"],
    "image/jpeg": [".jpg", ".jpeg"],
    "image/png": [".png"]
});

export const ALLOWED_EXTENSIONS = Object.freeze([".pdf", ".jpg", ".jpeg", ".png"]);

export const ACCEPTED_FILE_TYPES_ATTR =
    ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";

export const FILE_TYPE_INFO = Object.freeze({
    "application/pdf": {
        badge: "PDF",
        label: "PDF Document (application/pdf)"
    },
    "image/jpeg": {
        badge: "JPG",
        label: "JPEG Image (image/jpeg)"
    },
    "image/png": {
        badge: "PNG",
        label: "PNG Image (image/png)"
    }
});

export const EXTENSION_TO_MIME = Object.freeze({
    ".pdf": "application/pdf",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png"
});
