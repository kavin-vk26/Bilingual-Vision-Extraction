import { formatFileSize, getFileTypeInfo } from "../utils/fileValidation.js";

function SelectedFileCard({
    file,
    isUploading = false,
    uploadResult = null,
    onUpload,
    onReplace,
    onRemove
}) {
    if (!file) {
        return null;
    }

    const { badge, label } = getFileTypeInfo(file);
    const formattedSize = formatFileSize(file.size);
    const isUploaded = Boolean(uploadResult?.success);

    const statusLabel = isUploading
        ? "Uploading..."
        : isUploaded
            ? "Uploaded"
            : "Ready";

    const statusClass = isUploading
        ? "status-pill status-pill--loading"
        : isUploaded
            ? "status-pill status-pill--uploaded"
            : "status-pill status-pill--ready";

    return (
        <div className="file-card" aria-live="polite">
            <div className="file-card__top">
                <div className="file-card__main">
                    <div
                        className={`file-card__badge file-card__badge--${badge.toLowerCase()}`}
                        aria-hidden="true"
                    >
                        {badge}
                    </div>

                    <div className="file-card__details">
                        <div className="file-card__title-row">
                            <p className="file-card__name" title={file.name}>
                                {file.name}
                            </p>
                            <span className={statusClass}>{statusLabel}</span>
                        </div>

                        <dl className="file-card__meta">
                            <div className="file-card__meta-item">
                                <dt>Type</dt>
                                <dd>{label}</dd>
                            </div>
                            <div className="file-card__meta-item">
                                <dt>Size</dt>
                                <dd>{formattedSize}</dd>
                            </div>
                        </dl>
                    </div>
                </div>

                <div className="file-card__actions">
                    <button
                        type="button"
                        className="btn btn-primary"
                        onClick={onUpload}
                        disabled={isUploading || isUploaded}
                        aria-busy={isUploading}
                    >
                        {isUploading ? (
                            <>
                                <span className="spinner" aria-hidden="true" />
                                Uploading...
                            </>
                        ) : isUploaded ? (
                            "Uploaded"
                        ) : (
                            "Upload Document"
                        )}
                    </button>

                    <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={onReplace}
                        disabled={isUploading}
                    >
                        Replace File
                    </button>

                    <button
                        type="button"
                        className="btn btn-danger-ghost"
                        onClick={onRemove}
                        disabled={isUploading}
                    >
                        Remove
                    </button>
                </div>
            </div>

            {isUploaded && uploadResult.data ? (
                <dl className="upload-summary" aria-label="Server verification details">
                    <div className="upload-summary__item">
                        <dt>Server Reference</dt>
                        <dd className="upload-summary__mono">
                            {uploadResult.data.storedFilename}
                        </dd>
                    </div>
                    <div className="upload-summary__item">
                        <dt>Verified MIME</dt>
                        <dd>{uploadResult.data.mimeType}</dd>
                    </div>
                    <div className="upload-summary__item">
                        <dt>Temp Cleanup</dt>
                        <dd>
                            {uploadResult.data.tempFileCleanedUp ? "Cleaned up" : "Pending"}
                        </dd>
                    </div>
                </dl>
            ) : null}
        </div>
    );
}

export default SelectedFileCard;
