import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from "react";

export function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="shifo-input-field">
      <span className="shifo-input-label">{label}</span>
      {children}
      {error ? <span className="shifo-field-error">{error}</span> : null}
    </label>
  );
}

export function Input({
  error,
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { error?: boolean }) {
  return (
    <input
      className={["shifo-input", error ? "shifo-input-error" : "", className]
        .filter(Boolean)
        .join(" ")}
      {...props}
    />
  );
}

export function Textarea({
  error,
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { error?: boolean }) {
  return (
    <textarea
      className={["shifo-textarea", error ? "shifo-input-error" : "", className]
        .filter(Boolean)
        .join(" ")}
      {...props}
    />
  );
}
