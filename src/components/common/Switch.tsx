interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  /** Names the setting for screen readers. */
  label: string;
}

/** An on/off setting. The thumb's side says the state, not only its colour. */
export function Switch({ checked, onChange, label }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="switch"
      onClick={() => onChange(!checked)}
    >
      <span className="switch-thumb" aria-hidden="true" />
    </button>
  );
}
