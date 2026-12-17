import { expect, it } from "vitest";
import { PatientsService } from "./patients.service.js";

it("scopes a patient lookup to a clinic id", () => {
  expect(new PatientsService().scope("clinic01")).toBe("clinic01");
});
