import AlertBanner from "./AlertBanner.jsx";

function ExportControls({
    canExport = false,
    invalidFieldLabels = [],
    exportStatus = { variant: "success", message: "" },
    onExportJson,
    onExportCsv,
    onDismissStatus
}) {
    const hasValidationErrors = canExport && invalidFieldLabels.length > 0;

    return (
        <section className="export-bar" aria-labelledby="export-heading">
            <div className="export-bar__top">
                <div className="export-bar__info">
                    <h2 id="export-heading" className="export-bar__title">
                        Export Reviewed Results
                    </h2>
                    <p className="export-bar__subtitle">
                        {!canExport
                            ? "Run extraction to enable JSON and CSV downloads."
                            : hasValidationErrors
                                ? `Fix invalid field values before exporting: ${invalidFieldLabels.join(", ")}.`
                                : "Download your latest reviewed fields locally as schema-exact JSON or UTF-8 BOM CSV."}
                    </p>
                </div>

                <div className="export-bar__actions">
                    <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={onExportJson}
                        disabled={!canExport}
                    >
                        Export JSON
                    </button>
                    <button
                        type="button"
                        className="btn btn-primary"
                        onClick={onExportCsv}
                        disabled={!canExport}
                    >
                        Export CSV
                    </button>
                </div>
            </div>

            {exportStatus?.message ? (
                <AlertBanner
                    message={exportStatus.message}
                    variant={exportStatus.variant}
                    onDismiss={onDismissStatus}
                />
            ) : null}
        </section>
    );
}

export default ExportControls;
