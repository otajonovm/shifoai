import { BrandMark } from "./brand-mark.js";

export function PageLoader({
  label = "Yuklanmoqda…",
  compact = false,
}: {
  label?: string;
  compact?: boolean;
}) {
  return (
    <div
      className={compact ? "shifo-page-loader shifo-page-loader-compact" : "shifo-page-loader"}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="shifo-brand-loader">
        <span className="shifo-brand-loader-ring" aria-hidden="true" />
        <BrandMark size={compact ? 64 : 88} decorative animated />
      </div>
      <p>{label}</p>
    </div>
  );
}
