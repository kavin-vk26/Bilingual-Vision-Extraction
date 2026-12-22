import { formatFileSize, getFileTypeInfo } from "../utils/fileValidation.js";

function SelectedFileCard({ file, onReplace, onRemove }) {
    if (!file) {
        return null;
    }

    const { badge, label } = getFileTypeInfo(file);
    const formattedSize = formatFileSize(file.size);

    return (
        <div className="file-card" aria-live="polite">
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
                        <span className="status-pill status-pill--ready">Ready</span>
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
                <button type="button" className="btn btn-secondary" onClick={onReplace}>
                    Replace File
                </button>
                <button type="button" className="btn btn-danger-ghost" onClick={onRemove}>
                    Remove
                </button>
            </div>
        </div>
    );
}

export default SelectedFileCard;
