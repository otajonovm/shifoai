export function Spinner({ className }: { className?: string }) {
  return <span className={["shifo-spinner", className].filter(Boolean).join(" ")} aria-hidden="true" />;
}
