import type { ReactNode } from "react";

export type BadgeTone =
  | "neutral"
  | "success"
  | "warning"
  | "info"
  | "danger"
  | "yangi"
  | "tasdiqlangan"
  | "kutilmoqda"
  | "keldi"
  | "kelmadi"
  | "bekor";

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: BadgeTone;
}) {
  return <span className={`shifo-badge shifo-badge-${tone}`}>{children}</span>;
}
