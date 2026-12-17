import type { ReactNode } from "react";
import { Button } from "./button.js";

export function Modal({
  open,
  title,
  children,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  if (!open) {
    return null;
  }
  return (
    <div className="shifo-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="shifo-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>{title}</h2>
          <Button type="button" variant="ghost" onClick={onClose} aria-label="Yopish">
            Yopish
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
}
