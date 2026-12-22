import type { ReactNode } from "react";

export function Alert({
  children,
  tone = "info",
  title,
  onClose,
}: {
  children: ReactNode;
  tone?: "info" | "success" | "warning" | "danger";
  title?: string;
  onClose?: () => void;
}) {
  return (
    <div className={`shifo-alert shifo-alert-${tone}`} role="status">
      <div className="shifo-alert-body">
        {title ? <strong>{title}</strong> : null}
        <div>{children}</div>
      </div>
      {onClose ? (
        <button type="button" className="shifo-alert-close" onClick={onClose} aria-label="Yopish">
          ×
        </button>
      ) : null}
    </div>
  );
}
