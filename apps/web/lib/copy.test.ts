import { expect, it } from "vitest";
import { adminCopy, dashboardCopy, miniAppCopy } from "./copy";
import { loadDashboardShell } from "./dashboard";

function texts(value: unknown): string[] {
  if (typeof value === "string") {
    return [value];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item) => texts(item));
  }
  if (value && typeof value === "object") {
    return Object.values(value).flatMap((item) => texts(item));
  }
  return [];
}

it("keeps the shell copy in Uzbek Latin without sample patient data", () => {
  const all = [...texts(dashboardCopy), ...texts(miniAppCopy), ...texts(adminCopy)].join("\n");
  expect(all).not.toMatch(/[\u0400-\u04FF]/);
  expect(all).not.toMatch(/\+998/);
  expect(all).not.toMatch(/@/);
  expect(dashboardCopy.cards.length).toBe(3);
});

it("loads a configured dashboard shell", () => {
  expect(loadDashboardShell("dashboard")).toMatchObject({
    product: "ShifoAI",
    locale: "uz-Latn",
    surface: "dashboard",
    apiConfigured: true,
  });
  expect(loadDashboardShell("admin").surface).toBe("admin");
  expect(loadDashboardShell("miniapp").surface).toBe("miniapp");
});
