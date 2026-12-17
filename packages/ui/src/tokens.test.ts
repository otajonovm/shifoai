import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { colors, defaultLocale } from "./tokens.js";

it("keeps the ShifoAI MVP palette and Latin locale", () => {
  expect(colors.primary.toUpperCase()).toBe("#16447F");
  expect(colors.primaryHover.toUpperCase()).toBe("#14457D");
  expect(colors.accent.toUpperCase()).toBe("#29A566");
  expect(colors.canvas.toUpperCase()).toBe("#F8FAFC");
  expect(colors.line.toUpperCase()).toBe("#E2E8F0");
  expect(defaultLocale).toBe("uz-Latn");

  const css = readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "theme.css"),
    "utf8",
  );
  expect(css).toContain("#16447F");
  expect(css).toContain("#29A566");
  expect(css).toContain("#F8FAFC");
});
