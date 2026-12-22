const CAPABILITY_PILLS = ["AR / EN", "PDF · JPG · PNG", "Max 5 MB"];

function Header() {
    return (
        <header className="app-header">
            <div className="brand">
                <div className="brand__icon" aria-hidden="true">
                    <svg
                        viewBox="0 0 24 24"
                        width="24"
                        height="24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    >
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                        <polyline points="14 2 14 8 20 8" />
                        <line x1="8" y1="13" x2="16" y2="13" />
                        <line x1="8" y1="17" x2="13" y2="17" />
                    </svg>
                </div>
                <div className="brand__text">
                    <h1 className="brand__title">Bilingual Vision Extraction</h1>
                    <p className="brand__subtitle">
                        Arabic &amp; English Tenancy Contract Intelligence
                    </p>
                </div>
            </div>

            <ul className="meta-pills" aria-label="Supported document capabilities">
                {CAPABILITY_PILLS.map((pill) => (
                    <li key={pill} className="meta-pill">
                        {pill}
                    </li>
                ))}
            </ul>
        </header>
    );
}

export default Header;
