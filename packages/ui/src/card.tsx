import type { HTMLAttributes, ReactNode } from "react";

export function Card({
  children,
  className,
  ...props
}: HTMLAttributes<HTMLElement> & { children: ReactNode }) {
  return (
    <article className={["shifo-card", className].filter(Boolean).join(" ")} {...props}>
      {children}
    </article>
  );
}
