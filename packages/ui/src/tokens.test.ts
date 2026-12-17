import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { colors, defaultLocale } from "./tokens.js";

it("publishes the ShifoAI brand and Uzbek Latin default", () => {
  expect(colors.primary).toBe("#14457D");
  expect(colors.accent).toBe("#29A465");
  expect(defaultLocale).toBe("uz-Latn");
  const css = readFileSync(new URL("./theme.css", import.meta.url), "utf8");
  expect(css).toContain(colors.primary);
  expect(css).toContain(colors.accent);
});
