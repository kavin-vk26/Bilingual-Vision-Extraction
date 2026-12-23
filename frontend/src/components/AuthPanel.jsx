import { useState } from "react";
import AlertBanner from "./AlertBanner.jsx";

function formatSessionExpiry(expiresAt) {
    if (!expiresAt) {
        return "";
    }
    const parsed = new Date(expiresAt);
    if (Number.isNaN(parsed.getTime())) {
        return "";
    }
    return parsed.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit"
    });
}

function AuthPanel({
    session,
    isSigningIn,
    authError,
    onSignIn,
    onSignOut,
    onDismissError
}) {
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");

    async function handleSubmit(event) {
        event.preventDefault();
        const succeeded = await onSignIn({ username, password });
        if (succeeded) {
            setPassword("");
        }
    }

    const expiryLabel = formatSessionExpiry(session?.expiresAt);

    if (session) {
        return (
            <section
                className="auth-card auth-card--authenticated"
                aria-label="Active API session"
            >
                <div className="auth-strip">
                    <div className="auth-strip__info">
                        <span
                            className="auth-strip__icon auth-strip__icon--ok"
                            aria-hidden="true"
                        >
                            <svg
                                viewBox="0 0 24 24"
                                width="15"
                                height="15"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            >
                                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                            </svg>
                        </span>
                        <div className="auth-strip__text">
                            <span className="auth-strip__user">
                                Signed in as <strong>{session.username}</strong>
                            </span>
                            <span className="auth-strip__meta">
                                {session.role}
                                {expiryLabel ? ` · Session expires ${expiryLabel}` : ""}
                                {" · In-memory JWT"}
                            </span>
                        </div>
                    </div>

                    <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={onSignOut}
                    >
                        Sign Out
                    </button>
                </div>
            </section>
        );
    }

    return (
        <section className="auth-card" aria-labelledby="auth-session-heading">
            <div className="auth-card__top">
                <div className="auth-card__heading-group">
                    <span className="auth-card__icon" aria-hidden="true">
                        <svg
                            viewBox="0 0 24 24"
                            width="18"
                            height="18"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        >
                            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                        </svg>
                    </span>
                    <div>
                        <h2 id="auth-session-heading" className="auth-card__title">
                            Sign In to Extract
                        </h2>
                        <p className="auth-card__subtitle">
                            Enter your API credentials to enable extraction. Your short-lived
                            JWT stays in memory for this tab only.
                        </p>
                    </div>
                </div>

                <span className="auth-badge auth-badge--neutral">
                    Session Locked
                </span>
            </div>

            <form className="auth-form" onSubmit={handleSubmit} noValidate>
                <div className="auth-form__field">
                    <label htmlFor="auth-username" className="auth-form__label">
                        Username
                    </label>
                    <input
                        id="auth-username"
                        name="username"
                        type="text"
                        className="field-input auth-form__input"
                        autoComplete="username"
                        placeholder="Enter username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        disabled={isSigningIn}
                        required
                    />
                </div>

                <div className="auth-form__field">
                    <label htmlFor="auth-password" className="auth-form__label">
                        Password
                    </label>
                    <input
                        id="auth-password"
                        name="password"
                        type="password"
                        className="field-input auth-form__input"
                        autoComplete="current-password"
                        placeholder="Enter password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        disabled={isSigningIn}
                        required
                    />
                </div>

                <div className="auth-form__actions">
                    <button
                        type="submit"
                        className="btn btn-primary auth-form__submit"
                        disabled={isSigningIn || !username.trim() || !password}
                    >
                        {isSigningIn ? "Signing In..." : "Sign In"}
                    </button>
                </div>
            </form>

            {authError ? (
                <div className="auth-card__alert">
                    <AlertBanner
                        message={authError}
                        variant="error"
                        onDismiss={onDismissError}
                    />
                </div>
            ) : null}
        </section>
    );
}

export default AuthPanel;
