function AlertBanner({ message, onDismiss }) {
    if (!message) {
        return null;
    }

    return (
        <div className="alert alert--error" role="alert" aria-live="assertive">
            <div className="alert__content">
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
                <span className="alert__message">{message}</span>
            </div>

            <button
                type="button"
                className="alert__close"
                aria-label="Dismiss error message"
                onClick={onDismiss}
            >
                &times;
            </button>
        </div>
    );
}

export default AlertBanner;
