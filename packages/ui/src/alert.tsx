import type { ReactNode } from "react";

export function Alert({
  children,
  tone = "info",
  title,
}: {
  children: ReactNode;
  tone?: "info" | "success" | "danger";
  title?: string;
}) {
  return (
    <div className={`shifo-alert shifo-alert-${tone}`} role="status">
      {title ? <strong>{title}</strong> : null}
      <div>{children}</div>
    </div>
  );
}
