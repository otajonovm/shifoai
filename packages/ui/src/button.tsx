import type { ReactNode } from "react";

type Variant = "primary" | "ghost";

export function ButtonLink(props: { href: string; variant?: Variant; children: ReactNode }) {
  const variant = props.variant ?? "primary";
  return (
    <a className={`shifo-button shifo-button-${variant}`} href={props.href}>
      {props.children}
    </a>
  );
}
