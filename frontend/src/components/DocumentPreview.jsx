import { useEffect, useState } from "react";
import { getFileTypeInfo, getPreviewKind } from "../utils/fileValidation.js";

function DocumentPreview({ file }) {
    const [preview, setPreview] = useState({ file: null, url: "" });
    const [previewError, setPreviewError] = useState({ file: null, message: "" });

    const previewKind = getPreviewKind(file);

    useEffect(() => {
        if (!file || previewKind === "unsupported" || previewKind === "none") {
            setPreview({ file: null, url: "" });
            return undefined;
        }

        let objectUrl = "";
        try {
            objectUrl = URL.createObjectURL(file);
            setPreview({ file, url: objectUrl });
            setPreviewError({ file: null, message: "" });
        } catch {
            setPreview({ file: null, url: "" });
            setPreviewError({
                file,
                message: "Unable to create a local preview for this document."
            });
            return undefined;
        }

        // Revoke the temporary blob URL whenever the file changes or the component unmounts
        return () => {
            if (objectUrl) {
                URL.revokeObjectURL(objectUrl);
            }
        };
    }, [file, previewKind]);

    const activeUrl = preview.file === file ? preview.url : "";
    const activeError = previewError.file === file ? previewError.message : "";
    const typeInfo = file ? getFileTypeInfo(file) : null;

    function handleImageError() {
        setPreviewError({
            file,
            message:
                "Unable to display this image. The file may be corrupted or not a valid JPG/PNG image."
        });
    }

    return (
        <section className="preview-card" aria-labelledby="preview-heading">
            <div className="preview-card__header">
                <div>
                    <h2 id="preview-heading" className="preview-card__title">
                        Document Preview
                    </h2>
                    <p className="preview-card__subtitle">
                        {file
                            ? `Inspecting ${typeInfo.badge} before extraction`
                            : "Live local preview for JPG, PNG, and PDF contracts"}
                    </p>
                </div>

                {file && previewKind === "pdf" && activeUrl && !activeError ? (
                    <a
                        href={activeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-secondary btn-sm"
                    >
                        Open PDF in New Tab
                    </a>
                ) : null}
            </div>

            {!file ? (
                <div className="preview-empty">
                    <div className="preview-empty__icon" aria-hidden="true">
                        <svg
                            viewBox="0 0 24 24"
                            width="28"
                            height="28"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.6"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        >
                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                            <circle cx="12" cy="12" r="3" />
                        </svg>
                    </div>
                    <p className="preview-empty__title">No document selected</p>
                    <p className="preview-empty__text">
                        Select or drop a PDF, JPG, or PNG tenancy contract above to preview it here.
                    </p>
                </div>
            ) : previewKind === "unsupported" ? (
                <div className="preview-fallback" role="status">
                    <p className="preview-fallback__title">Preview not supported</p>
                    <p className="preview-fallback__text">
                        This file format cannot be previewed in the browser. Please choose a valid
                        PDF, JPG, or PNG file.
                    </p>
                </div>
            ) : activeError ? (
                <div className="preview-fallback preview-fallback--error" role="alert">
                    <p className="preview-fallback__title">Preview unavailable</p>
                    <p className="preview-fallback__text">{activeError}</p>
                </div>
            ) : !activeUrl ? (
                <div className="preview-empty">
                    <p className="preview-empty__text">Preparing document preview...</p>
                </div>
            ) : previewKind === "image" ? (
                <div className="preview-stage preview-stage--image">
                    <img
                        src={activeUrl}
                        alt={`Preview of ${file.name}`}
                        className="preview-image"
                        onError={handleImageError}
                    />
                </div>
            ) : (
                <div className="preview-stage preview-stage--pdf">
                    <iframe
                        src={activeUrl}
                        title={`PDF preview of ${file.name}`}
                        className="preview-pdf"
                    />
                </div>
            )}
        </section>
    );
}

export default DocumentPreview;
