import { formatFileSize, getFileTypeInfo } from "../utils/fileValidation.js";

function SelectedFileCard({
    file,
    isProcessing = false,
    hasResult = false,
    hasRetryableError = false,
    onExtract,
    onReplace,
    onRemove
}) {
    if (!file) {
        return null;
    }

    const { badge, label } = getFileTypeInfo(file);
    const formattedSize = formatFileSize(file.size);

    const statusLabel = isProcessing
        ? "Extracting..."
        : hasResult
            ? "Extracted"
            : hasRetryableError
                ? "Retry Needed"
                : "Ready";

    const statusClass = isProcessing
        ? "status-pill status-pill--loading"
        : hasResult
            ? "status-pill status-pill--uploaded"
            : hasRetryableError
                ? "status-pill status-pill--error"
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
                        onClick={onExtract}
                        disabled={isProcessing || hasResult}
                        aria-busy={isProcessing}
                    >
                        {isProcessing ? (
                            <>
                                <span className="spinner" aria-hidden="true" />
                                Extracting...
                            </>
                        ) : hasResult ? (
                            "Extracted"
                        ) : hasRetryableError ? (
                            "Retry Extraction"
                        ) : (
                            "Extract Contract Data"
                        )}
                    </button>

                    <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={onReplace}
                        disabled={isProcessing}
                    >
                        Replace File
                    </button>

                    <button
                        type="button"
                        className="btn btn-danger-ghost"
                        onClick={onRemove}
                        disabled={isProcessing}
                    >
                        Remove
                    </button>
                </div>
            </div>
        </div>
    );
}

export default SelectedFileCard;
