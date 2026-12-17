import { expect, it } from "vitest";
import { AppointmentsService } from "./appointments.service.js";

it("scopes an appointment lookup to a clinic id", () => {
  expect(new AppointmentsService().scope("clinic01")).toBe("clinic01");
});
