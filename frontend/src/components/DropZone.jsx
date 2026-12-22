import { useRef, useState } from "react";
import { MAX_FILE_SIZE_MB } from "../constants/uploadConfig.js";

function DropZone({ onFilesSelected, onBrowseClick, hasError }) {
    const [isDragOver, setIsDragOver] = useState(false);
    const dragDepthRef = useRef(0);

    function handleDragEnter(event) {
        event.preventDefault();
        event.stopPropagation();
        dragDepthRef.current += 1;
        setIsDragOver(true);
    }

    function handleDragOver(event) {
        event.preventDefault();
        event.stopPropagation();
    }

    function handleDragLeave(event) {
        event.preventDefault();
        event.stopPropagation();
        dragDepthRef.current -= 1;
        if (dragDepthRef.current <= 0) {
            dragDepthRef.current = 0;
            setIsDragOver(false);
        }
    }

    function handleDrop(event) {
        event.preventDefault();
        event.stopPropagation();
        dragDepthRef.current = 0;
        setIsDragOver(false);

        const droppedFiles = event.dataTransfer?.files;
        onFilesSelected(droppedFiles);
    }

    function handleKeyDown(event) {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onBrowseClick();
        }
    }

    function handleBrowseClick(event) {
        event.stopPropagation();
        onBrowseClick();
    }

    const dropZoneClasses = [
        "drop-zone",
        isDragOver ? "is-dragover" : "",
        hasError ? "is-error" : ""
    ]
        .filter(Boolean)
        .join(" ");

    return (
        <div
            className={dropZoneClasses}
            role="button"
            tabIndex={0}
            aria-describedby="upload-constraints"
            onClick={onBrowseClick}
            onKeyDown={handleKeyDown}
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
        >
            <div className="drop-zone__icon" aria-hidden="true">
                <svg
                    viewBox="0 0 24 24"
                    width="32"
                    height="32"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                >
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" y1="3" x2="12" y2="15" />
                </svg>
            </div>

            <p className="drop-zone__prompt">
                {isDragOver
                    ? "Drop your contract to select it"
                    : "Drag and drop your contract here"}
            </p>
            <p className="drop-zone__divider">or</p>

            <button
                type="button"
                className="btn btn-primary"
                onClick={handleBrowseClick}
            >
                Browse Files
            </button>

            <p id="upload-constraints" className="drop-zone__hint">
                Accepted formats: PDF, JPG, JPEG, PNG &middot; Maximum size: {MAX_FILE_SIZE_MB} MB
            </p>
        </div>
    );
}

export default DropZone;
