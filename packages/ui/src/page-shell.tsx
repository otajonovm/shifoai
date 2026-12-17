import type { ReactNode } from "react";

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
    >
      <header className="shifo-topbar">
        <div className="shifo-brand-lockup">
          <span className="shifo-mark" aria-hidden="true" />
          <div>
            <p className="shifo-eyebrow">{props.eyebrow}</p>
            <p className="shifo-wordmark">{props.product}</p>
          </div>
        </div>
        {props.actions}
      </header>
      <main id="content" className="shifo-main">
        <h1>{props.title}</h1>
        {props.lede ? <p className="shifo-lede">{props.lede}</p> : null}
        {props.notice ? (
          <p className="shifo-notice" role="note">
            {props.notice}
          </p>
        ) : null}
        {props.children}
        <p className="shifo-footnote">ShifoAI · O'zbekiston klinikalari uchun</p>
      </main>
    </div>
  );
}
