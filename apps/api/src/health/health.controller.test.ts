import { expect, it, vi } from "vitest";
import { HealthController } from "./health.controller.js";

it("reports the API as healthy", () => {
  const prisma = { $queryRaw: vi.fn() };
  expect(new HealthController(prisma as never).health()).toEqual({
    status: "ok",
    service: "api",
  });
  expect(new HealthController(prisma as never).live()).toEqual({ status: "ok" });
});
