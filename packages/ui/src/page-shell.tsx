import type { ReactNode } from "react";
import { BrandMark } from "./brand-mark.js";

export function PageShell(props: {
  product: string;
  eyebrow: string;
  title: string;
  lede?: string;
  notice?: string;
  actions?: ReactNode;
  apiConfigured: boolean;
  variant?: "dashboard" | "miniapp" | "admin";
  children: ReactNode;
}) {
  const variant = props.variant ?? "dashboard";
  return (
    <div
      className={`shifo-shell shifo-shell-${variant}`}
      data-api-configured={props.apiConfigured ? "true" : "false"}
      style={{ minHeight: "100vh" }}
    >
      <header className="shifo-topbar">
        <div className="shifo-brand">
          <BrandMark size={36} decorative />
          <div>
            <p style={{ margin: 0, color: "var(--shifo-muted)", fontSize: "0.78rem", fontWeight: 700 }}>
              {props.eyebrow}
            </p>
            <p className="shifo-wordmark">{props.product}</p>
          </div>
        </div>
        {props.actions}
      </header>
      <main id="content" className="shifo-content">
        <h1 style={{ marginTop: 0, color: "var(--shifo-primary)" }}>{props.title}</h1>
        {props.lede ? <p style={{ color: "var(--shifo-muted)" }}>{props.lede}</p> : null}
        {props.notice ? (
          <div className="shifo-alert shifo-alert-success" role="note">
            {props.notice}
          </div>
        ) : null}
        {props.children}
      </main>
    </div>
  );
}
