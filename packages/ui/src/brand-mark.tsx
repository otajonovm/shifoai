import {
  BRAND_HEART_PATH,
  BRAND_MARK_POTRACE,
  BRAND_MARK_SCALE,
  BRAND_MARK_TRANSLATE,
  BRAND_MARK_VIEWBOX,
  BRAND_PERSON_PATHS,
} from "./brand-paths.js";

interface BrandMarkProps {
  size?: number;
  className?: string;
  decorative?: boolean;
  animated?: boolean;
}

export function BrandMark({
  size = 32,
  className,
  decorative = false,
  animated = false,
}: BrandMarkProps) {
  return (
    <svg
      className={["shifo-brand-logo", animated ? "shifo-brand-logo-animated" : "", className]
        .filter(Boolean)
        .join(" ")}
      width={size}
      height={size}
      viewBox={BRAND_MARK_VIEWBOX}
      fill="none"
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : "ShifoAI"}
      aria-hidden={decorative ? true : undefined}
    >
      <g transform={`scale(${BRAND_MARK_SCALE}) ${BRAND_MARK_TRANSLATE}`}>
        <g transform={BRAND_MARK_POTRACE}>
          <path className="shifo-brand-heart" fill="#16447F" d={BRAND_HEART_PATH} />
          {BRAND_PERSON_PATHS.map((d) => (
            <path key={d.slice(0, 24)} className="shifo-brand-person" fill="#29A566" d={d} />
          ))}
        </g>
      </g>
    </svg>
  );
}

interface BrandLogoProps {
  markSize?: number;
  showWordmark?: boolean;
  className?: string;
}

export function BrandLogo({ markSize = 32, showWordmark = true, className }: BrandLogoProps) {
  return (
    <div className={["shifo-brand", className].filter(Boolean).join(" ")}>
      <BrandMark size={markSize} decorative={showWordmark} />
      {showWordmark ? <span className="shifo-wordmark">ShifoAI</span> : null}
    </div>
  );
}
