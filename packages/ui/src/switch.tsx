export function Switch({
  checked,
  onChange,
  label,
  hideLabel = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hideLabel?: boolean;
}) {
  return (
    <label className="shifo-switch">
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="shifo-switch-track" aria-hidden="true" />
      <span className={hideLabel ? "shifo-sr-only" : undefined}>{label}</span>
    </label>
  );
}
