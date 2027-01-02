import type { CSSProperties, HTMLAttributes } from "react";

export function Skeleton({
  className,
  style,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { style?: CSSProperties }) {
  return (
    <span
      className={["shifo-skeleton", className].filter(Boolean).join(" ")}
      style={style}
      aria-hidden="true"
      {...props}
    />
  );
}
