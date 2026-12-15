interface RuleProps {
    label: string;
    description?: string;
    checked: boolean;
    disabled?: boolean;
    onChange: (enabled: boolean) => void;
}

export function Rule({ label, description, checked, disabled, onChange }: RuleProps) {
    return <label className="rule" title={description}>
        <input type="checkbox" checked={checked} disabled={disabled}
            onChange={event => onChange(event.target.checked)} />
        <span className="tick-box" aria-hidden="true">
            <svg viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="3">
                <path d="M6 13.5L13 21l11-13" />
            </svg>
        </span>
        {label}
    </label>;
}
