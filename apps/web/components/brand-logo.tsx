interface BrandMarkProps {
  size?: number;
  className?: string;
  decorative?: boolean;
}

export function BrandMark({ size = 32, className, decorative = false }: BrandMarkProps) {
  return (
    <svg
      className={["shifo-brand-logo", className].filter(Boolean).join(" ")}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : "ShifoAI"}
      aria-hidden={decorative ? true : undefined}
    >
      <path
        d="M32 17C29 11.5 24 8 18.5 8 11.6 8 6 13.6 6 20.5 6 31 15 41 32 58"
        stroke="#16447F"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M32 17C35 11.5 40 8 45.5 8 52.4 8 58 13.6 58 20.5 58 30 51.5 38.5 41 48"
        stroke="#16447F"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="21" r="5" fill="#29A566" />
      <path
        d="M19 22C21 30 26 32.5 32 34.5 38 32.5 43 30 45 22"
        stroke="#29A566"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M27.5 33.5H36.5L34.4 46C33.8 48.4 30.2 48.4 29.6 46Z" fill="#29A566" />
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
