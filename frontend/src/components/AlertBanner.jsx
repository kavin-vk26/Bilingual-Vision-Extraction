function AlertBanner({
    message,
    variant = "error",
    actionLabel = "",
    onAction,
    actionDisabled = false,
    onDismiss
}) {
    if (!message) {
        return null;
    }

    const isSuccess = variant === "success";

    return (
        <div
            className={`alert ${isSuccess ? "alert--success" : "alert--error"}`}
            role={isSuccess ? "status" : "alert"}
            aria-live={isSuccess ? "polite" : "assertive"}
        >
            <div className="alert__content">
                {isSuccess ? (
                    <svg
                        className="alert__icon"
                        viewBox="0 0 24 24"
                        width="18"
                        height="18"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                    >
                        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                        <polyline points="22 4 12 14.01 9 11.01" />
                    </svg>
                ) : (
                    <svg
                        className="alert__icon"
                        viewBox="0 0 24 24"
                        width="18"
                        height="18"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                    >
                        <circle cx="12" cy="12" r="10" />
                        <line x1="12" y1="8" x2="12" y2="12" />
                        <line x1="12" y1="16" x2="12.01" y2="16" />
                    </svg>
                )}
                <span className="alert__message">{message}</span>
            </div>

            <div className="alert__actions">
                {actionLabel && onAction ? (
                    <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={onAction}
                        disabled={actionDisabled}
                    >
                        {actionLabel}
                    </button>
                ) : null}

                <button
                    type="button"
                    className="alert__close"
                    aria-label={isSuccess ? "Dismiss success message" : "Dismiss error message"}
                    onClick={onDismiss}
                >
                    &times;
                </button>
            </div>
        </div>
    );
}

export default AlertBanner;
