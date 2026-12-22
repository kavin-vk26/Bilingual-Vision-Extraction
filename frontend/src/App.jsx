import { useEffect, useRef, useState } from "react";
import { ACCEPTED_FILE_TYPES_ATTR } from "./constants/uploadConfig.js";
import { validateFileList } from "./utils/fileValidation.js";
import { uploadDocument } from "./services/uploadApi.js";
import Header from "./components/Header.jsx";
import DropZone from "./components/DropZone.jsx";
import AlertBanner from "./components/AlertBanner.jsx";
import SelectedFileCard from "./components/SelectedFileCard.jsx";
import DocumentPreview from "./components/DocumentPreview.jsx";

function App() {
    const [selectedFile, setSelectedFile] = useState(null);
    const [errorMessage, setErrorMessage] = useState("");
    const [isUploading, setIsUploading] = useState(false);
    const [uploadResult, setUploadResult] = useState(null);
    const [showSuccessBanner, setShowSuccessBanner] = useState(false);

    const fileInputRef = useRef(null);
    const isUploadingRef = useRef(false);

    // Prevent the browser from opening a dropped file in the tab if the user misses the drop zone
    useEffect(() => {
        function preventBrowserDrop(event) {
            event.preventDefault();
        }

        window.addEventListener("dragover", preventBrowserDrop);
        window.addEventListener("drop", preventBrowserDrop);

        return () => {
            window.removeEventListener("dragover", preventBrowserDrop);
            window.removeEventListener("drop", preventBrowserDrop);
        };
    }, []);

    function resetNativeInput() {
        if (fileInputRef.current) {
            fileInputRef.current.value = "";
        }
    }

    function handleFilesSelected(fileList) {
        if (isUploadingRef.current) {
            return;
        }

        const result = validateFileList(fileList);

        if (!result.valid) {
            setErrorMessage(result.error);
            setShowSuccessBanner(false);
            resetNativeInput();
            return;
        }

        setSelectedFile(result.file);
        setErrorMessage("");
        setUploadResult(null);
        setShowSuccessBanner(false);
        resetNativeInput();
    }

    function handleInputChange(event) {
        const { files } = event.target;
        if (!files || files.length === 0) {
            return;
        }
        handleFilesSelected(files);
    }

    function handleBrowseClick() {
        if (isUploadingRef.current) {
            return;
        }
        fileInputRef.current?.click();
    }

    function handleRemoveFile() {
        if (isUploadingRef.current) {
            return;
        }
        setSelectedFile(null);
        setErrorMessage("");
        setUploadResult(null);
        setShowSuccessBanner(false);
        resetNativeInput();
    }

    async function handleUploadDocument() {
        if (!selectedFile || isUploadingRef.current) {
            return;
        }

        isUploadingRef.current = true;
        setIsUploading(true);
        setErrorMessage("");
        setUploadResult(null);
        setShowSuccessBanner(false);

        try {
            const response = await uploadDocument(selectedFile);
            setUploadResult(response);
            setShowSuccessBanner(true);
        } catch (err) {
            setErrorMessage(err.message || "Document upload failed. Please try again.");
        } finally {
            isUploadingRef.current = false;
            setIsUploading(false);
        }
    }

    function handleDismissError() {
        setErrorMessage("");
    }

    function handleDismissSuccess() {
        setShowSuccessBanner(false);
    }

    return (
        <div className="page-shell">
            <Header />

            <main className="workspace">
                <section className="upload-card" aria-labelledby="upload-heading">
                    <div className="upload-card__header">
                        <h2 id="upload-heading" className="upload-card__title">
                            Upload Tenancy Contract
                        </h2>
                        <p className="upload-card__description">
                            Drag and drop or select a bilingual tenancy contract, preview it, and
                            upload it for server-side validation.
                        </p>
                    </div>

                    <input
                        ref={fileInputRef}
                        type="file"
                        className="sr-only"
                        accept={ACCEPTED_FILE_TYPES_ATTR}
                        aria-label="Choose a PDF, JPG, JPEG, or PNG tenancy contract"
                        onChange={handleInputChange}
                    />

                    {!selectedFile ? (
                        <DropZone
                            onFilesSelected={handleFilesSelected}
                            onBrowseClick={handleBrowseClick}
                            hasError={Boolean(errorMessage)}
                        />
                    ) : (
                        <SelectedFileCard
                            file={selectedFile}
                            isUploading={isUploading}
                            uploadResult={uploadResult}
                            onUpload={handleUploadDocument}
                            onReplace={handleBrowseClick}
                            onRemove={handleRemoveFile}
                        />
                    )}

                    <AlertBanner
                        message={errorMessage}
                        variant="error"
                        onDismiss={handleDismissError}
                    />

                    {!errorMessage && showSuccessBanner && uploadResult?.message ? (
                        <AlertBanner
                            message={uploadResult.message}
                            variant="success"
                            onDismiss={handleDismissSuccess}
                        />
                    ) : null}
                </section>

                <DocumentPreview file={selectedFile} />
            </main>

            <footer className="app-footer">
                <p>
                    Client-side checks provide instant feedback; final file verification occurs on
                    the server. Use synthetic or redacted sample documents for testing.
                </p>
            </footer>
        </div>
    );
}

export default App;
