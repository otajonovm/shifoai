import { expect, it } from "vitest";
import { patientSchema } from "./clinical.js";
import { dashboardShellSchema } from "./surface.js";

it("allows the same phone on two patient records", () => {
  const shared = "+998901112233";
  const base = {
    clinicId: "clinic01",
    branchId: null,
    fullName: "Bemor",
    phoneE164: shared,
    mergedIntoId: null,
    mergedAt: null,
  };
  const first = patientSchema.parse({ ...base, id: "patient_1" });
  const second = patientSchema.parse({ ...base, id: "patient_2" });
  expect(first.phoneE164).toBe(second.phoneE164);
});

it("describes the web shell in Uzbek Latin", () => {
  expect(
    dashboardShellSchema.parse({
      product: "ShifoAI",
      locale: "uz-Latn",
      surface: "admin",
      apiConfigured: false,
    }).locale,
  ).toBe("uz-Latn");
});
