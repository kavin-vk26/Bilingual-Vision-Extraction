import { useEffect, useRef, useState } from "react";
import { ACCEPTED_FILE_TYPES_ATTR } from "./constants/uploadConfig.js";
import { validateFileList } from "./utils/fileValidation.js";
import {
    createEditableFieldsFromResult,
    resetAllFields,
    resetSingleField,
    updateSingleField
} from "./utils/reviewFields.js";
import {
    exportExtractionAsCsv,
    exportExtractionAsJson,
    validateEditedFieldsForExport
} from "./utils/exportUtils.js";
import { requestAccessToken } from "./services/authApi.js";
import { extractContractDocument } from "./services/extractionApi.js";
import Header from "./components/Header.jsx";
import AuthPanel from "./components/AuthPanel.jsx";
import DropZone from "./components/DropZone.jsx";
import AlertBanner from "./components/AlertBanner.jsx";
import SelectedFileCard from "./components/SelectedFileCard.jsx";
import ExportControls from "./components/ExportControls.jsx";
import DocumentPreview from "./components/DocumentPreview.jsx";
import ExtractionResults from "./components/ExtractionResults.jsx";

function App() {
    // JWT session stays strictly in React memory (never persisted to localStorage)
    const [authSession, setAuthSession] = useState(null);
    const [isSigningIn, setIsSigningIn] = useState(false);
    const [authError, setAuthError] = useState("");

    const [selectedFile, setSelectedFile] = useState(null);
    const [errorMessage, setErrorMessage] = useState("");
    const [canRetry, setCanRetry] = useState(false);
    const [isExtracting, setIsExtracting] = useState(false);
    const [extractionResult, setExtractionResult] = useState(null);
    const [editedFields, setEditedFields] = useState(null);
    const [showSuccessBanner, setShowSuccessBanner] = useState(false);
    const [exportStatus, setExportStatus] = useState({ variant: "success", message: "" });

    const fileInputRef = useRef(null);
    const isExtractingRef = useRef(false);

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

    async function handleSignIn(credentials) {
        if (isSigningIn) {
            return false;
        }

        setIsSigningIn(true);
        setAuthError("");

        try {
            const session = await requestAccessToken(credentials);
            setAuthSession(session);
            // Clear any prior 401 session error so user can immediately extract
            setErrorMessage((prev) =>
                prev && /sign in|session/i.test(prev) ? "" : prev
            );
            return true;
        } catch (err) {
            setAuthError(err.message || "Unable to sign in. Please try again.");
            return false;
        } finally {
            setIsSigningIn(false);
        }
    }

    function handleSignOut() {
        setAuthSession(null);
        setAuthError("");
    }

    function handleDismissAuthError() {
        setAuthError("");
    }

    function handleFilesSelected(fileList) {
        if (isExtractingRef.current) {
            return;
        }

        const result = validateFileList(fileList);

        if (!result.valid) {
            setErrorMessage(result.error);
            setCanRetry(false);
            setShowSuccessBanner(false);
            resetNativeInput();
            return;
        }

        setSelectedFile(result.file);
        setErrorMessage("");
        setCanRetry(false);
        setExtractionResult(null);
        setEditedFields(null);
        setShowSuccessBanner(false);
        setExportStatus({ variant: "success", message: "" });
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
        if (isExtractingRef.current) {
            return;
        }
        fileInputRef.current?.click();
    }

    function handleRemoveFile() {
        if (isExtractingRef.current) {
            return;
        }
        setSelectedFile(null);
        setErrorMessage("");
        setCanRetry(false);
        setExtractionResult(null);
        setEditedFields(null);
        setShowSuccessBanner(false);
        setExportStatus({ variant: "success", message: "" });
        resetNativeInput();
    }

    async function handleExtractDocument() {
        if (!selectedFile || isExtractingRef.current) {
            return;
        }

        if (!authSession?.token) {
            setErrorMessage(
                "Please sign in to your API session above before extracting a contract. Your selected document is preserved."
            );
            setCanRetry(false);
            return;
        }

        isExtractingRef.current = true;
        setIsExtracting(true);
        setErrorMessage("");
        setCanRetry(false);
        setExtractionResult(null);
        setEditedFields(null);
        setShowSuccessBanner(false);
        setExportStatus({ variant: "success", message: "" });

        try {
            const response = await extractContractDocument(selectedFile, {
                token: authSession.token
            });
            setExtractionResult(response);
            setEditedFields(createEditableFieldsFromResult(response));
            setShowSuccessBanner(true);
        } catch (err) {
            if (err.authError || err.status === 401) {
                setAuthSession(null);
            }
            // Selected document stays preserved so the user can sign in or retry manually
            setErrorMessage(
                err.message || "Document extraction failed. Please try again."
            );
            setCanRetry(Boolean(err.retryable));
        } finally {
            isExtractingRef.current = false;
            setIsExtracting(false);
        }
    }

    function handleFieldChange(key, nextRawValue) {
        setEditedFields((prev) =>
            prev ? updateSingleField(prev, key, nextRawValue) : prev
        );
        setExportStatus({ variant: "success", message: "" });
    }

    function handleResetField(key) {
        if (!extractionResult) {
            return;
        }
        setEditedFields((prev) =>
            prev ? resetSingleField(prev, key, extractionResult) : prev
        );
        setExportStatus({ variant: "success", message: "" });
    }

    function handleResetAllFields() {
        if (!extractionResult) {
            return;
        }
        setEditedFields(resetAllFields(extractionResult));
        setExportStatus({ variant: "success", message: "" });
    }

    function handleExportJson() {
        if (!extractionResult || !editedFields || isExtractingRef.current) {
            return;
        }

        try {
            const filename = exportExtractionAsJson(extractionResult, editedFields);
            setExportStatus({
                variant: "success",
                message: `Exported ${filename} (exact assessment JSON schema).`
            });
        } catch (err) {
            setExportStatus({
                variant: "error",
                message: err.message || "Unable to export JSON."
            });
        }
    }

    function handleExportCsv() {
        if (!extractionResult || !editedFields || isExtractingRef.current) {
            return;
        }

        try {
            const filename = exportExtractionAsCsv(extractionResult, editedFields);
            setExportStatus({
                variant: "success",
                message: `Exported ${filename} (UTF-8 with BOM for spreadsheet compatibility).`
            });
        } catch (err) {
            setExportStatus({
                variant: "error",
                message: err.message || "Unable to export CSV."
            });
        }
    }

    function handleDismissExportStatus() {
        setExportStatus({ variant: "success", message: "" });
    }

    function handleDismissError() {
        setErrorMessage("");
        setCanRetry(false);
    }

    function handleDismissSuccess() {
        setShowSuccessBanner(false);
    }

    const hasResult = Boolean(extractionResult && editedFields);
    const canExport = hasResult && !isExtracting;
    const exportValidation = hasResult
        ? validateEditedFieldsForExport(editedFields)
        : { valid: true, errors: [] };
    const invalidFieldLabels = exportValidation.errors.map((item) => item.label);

    return (
        <div className={`page-shell ${hasResult ? "page-shell--wide" : ""}`}>
            <a href="#main-workspace" className="skip-link">
                Skip to main workspace
            </a>

            <Header />

            <main id="main-workspace" className="workspace">
                <AuthPanel
                    session={authSession}
                    isSigningIn={isSigningIn}
                    authError={authError}
                    onSignIn={handleSignIn}
                    onSignOut={handleSignOut}
                    onDismissError={handleDismissAuthError}
                />

                <section className="upload-card" aria-labelledby="upload-heading">
                    <div className="upload-card__header">
                        <h2 id="upload-heading" className="upload-card__title">
                            Upload Tenancy Contract
                        </h2>
                        <p className="upload-card__description">
                            Drag and drop or select a bilingual Arabic–English tenancy contract
                            (PNG, JPG, or single-page PDF), preview it, and review or edit the
                            extracted fields.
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
                            isProcessing={isExtracting}
                            hasResult={hasResult}
                            hasRetryableError={canRetry}
                            onExtract={handleExtractDocument}
                            onReplace={handleBrowseClick}
                            onRemove={handleRemoveFile}
                        />
                    )}

                    {isExtracting ? (
                        <div className="loading-banner" role="status" aria-live="polite">
                            <span
                                className="spinner spinner--primary"
                                aria-hidden="true"
                            />
                            <span>
                                Running bilingual vision extraction on the server. Your document
                                preview remains available below...
                            </span>
                        </div>
                    ) : null}

                    <AlertBanner
                        message={errorMessage}
                        variant="error"
                        actionLabel={canRetry && selectedFile ? "Retry Extraction" : ""}
                        onAction={handleExtractDocument}
                        actionDisabled={isExtracting}
                        onDismiss={handleDismissError}
                    />

                    {!errorMessage && showSuccessBanner && extractionResult ? (
                        <AlertBanner
                            message={
                                extractionResult.document_type === "unknown"
                                    ? "Document processed: classified as an unrelated document (no tenancy fields fabricated)."
                                    : "Tenancy contract extracted successfully. Review and edit any field below."
                            }
                            variant="success"
                            onDismiss={handleDismissSuccess}
                        />
                    ) : null}
                </section>

                <ExportControls
                    canExport={canExport}
                    invalidFieldLabels={invalidFieldLabels}
                    exportStatus={exportStatus}
                    onExportJson={handleExportJson}
                    onExportCsv={handleExportCsv}
                    onDismissStatus={handleDismissExportStatus}
                />

                <div className={hasResult ? "results-grid" : ""}>
                    <DocumentPreview file={selectedFile} />
                    {hasResult ? (
                        <ExtractionResults
                            result={extractionResult}
                            editedFields={editedFields}
                            onFieldChange={handleFieldChange}
                            onResetField={handleResetField}
                            onResetAll={handleResetAllFields}
                        />
                    ) : null}
                </div>
            </main>

            <footer className="app-footer">
                <p>
                    Client-side checks provide instant feedback; final verification and extraction
                    occur on the server. Use synthetic or redacted sample documents for testing.
                </p>
            </footer>
        </div>
    );
}

export default App;
