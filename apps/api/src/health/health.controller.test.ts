import { expect, it } from "vitest";
import { HealthController } from "./health.controller.js";

it("reports the API as healthy", () => {
  expect(new HealthController().health()).toEqual({ status: "ok", service: "api" });
});
