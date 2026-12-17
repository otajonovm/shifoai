export const colors = {
  primary: "#16447F",
  primaryHover: "#103562",
  primaryTint: "#E7EEF7",
  accent: "#29A566",
  accentTint: "#E3F5EA",
  accentFg: "#052E16",
  background: "#FFFFFF",
  foreground: "#0F172A",
  muted: "#F8FAFC",
  mutedForeground: "#64748B",
  border: "#E2E8F0",
  input: "#CBD5E1",
  destructive: "#DC2626",
} as const;

export const status = {
  yangi: { fg: "#7C3AED", bg: "#EDE9FE" },
  tasdiqlangan: { fg: "#16A34A", bg: "#F0FDF4" },
  kutilmoqda: { fg: "#D97706", bg: "#FFFBEB" },
  kelmadi: { fg: "#D97706", bg: "#FEF3C7" },
  bekor: { fg: "#6B7280", bg: "#F3F4F6" },
} as const;

export const sizes = {
  radius: 12,
  controlHeight: 48,
  primaryButtonHeightMobile: 56,
  switchWidth: 52,
  switchHeight: 32,
  sidebarWidth: 264,
  topbarHeight: 72,
} as const;

export const defaultLocale = "uz-Latn" as const;
