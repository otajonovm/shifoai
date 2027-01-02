import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { colors, defaultLocale, sizes, status } from "./tokens.js";

const css = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "theme.css"),
  "utf8",
);

it("keeps the ShifoAI palette and Latin locale", () => {
  expect(colors.primary).toBe("#16447F");
  expect(colors.primaryHover).toBe("#103562");
  expect(colors.primaryTint).toBe("#E7EEF7");
  expect(colors.accent).toBe("#29A566");
  expect(colors.accentTint).toBe("#E3F5EA");
  expect(colors.accentFg).toBe("#052E16");
  expect(colors.muted).toBe("#F8FAFC");
  expect(colors.mutedForeground).toBe("#475569");
  expect(colors.border).toBe("#E2E8F0");
  expect(colors.input).toBe("#CBD5E1");
  expect(colors.destructive).toBe("#DC2626");
  expect(sizes.radius).toBe(12);
  expect(defaultLocale).toBe("uz-Latn");
});

it("exposes the design tokens as CSS variables on :root", () => {
  const expected: Record<string, string> = {
    "--primary": "#16447F",
    "--primary-hover": "#103562",
    "--primary-tint": "#E7EEF7",
    "--accent": "#29A566",
    "--accent-tint": "#E3F5EA",
    "--accent-fg": "#052E16",
    "--background": "#FFFFFF",
    "--foreground": "#0F172A",
    "--muted": "#F8FAFC",
    "--muted-foreground": "#475569",
    "--border": "#E2E8F0",
    "--input": "#CBD5E1",
    "--destructive": "#DC2626",
    "--radius": "12px",
    "--status-yangi-fg": "#7C3AED",
    "--status-yangi-bg": "#EDE9FE",
    "--status-tasdiqlangan-fg": "#16A34A",
    "--status-tasdiqlangan-bg": "#F0FDF4",
    "--status-kutilmoqda-fg": "#D97706",
    "--status-kutilmoqda-bg": "#FFFBEB",
    "--status-kelmadi-fg": "#D97706",
    "--status-kelmadi-bg": "#FEF3C7",
    "--status-bekor-fg": "#6B7280",
    "--status-bekor-bg": "#F3F4F6",
  };
  for (const [name, value] of Object.entries(expected)) {
    expect(css).toContain(`${name}: ${value};`);
  }
  expect(status.kelmadi.bg).toBe("#FEF3C7");
});

it("respects reduced motion for loaders and skeletons", () => {
  expect(css).toContain("@media (prefers-reduced-motion: reduce)");
  expect(css).toContain(".shifo-skeleton");
  expect(css).toContain(".shifo-brand-loader");
  expect(css).toContain("#16447F");
  expect(css).toContain("#29A566");
});
