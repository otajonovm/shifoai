import { describe, expect, it } from "vitest";
import { selectPatientByPhoneAndName } from "./patient-match.js";

const family = [
  { id: "p1", fullName: "Aziza Karimova", phoneE164: "+998901234567" },
  { id: "p2", fullName: "Jasur Karimov", phoneE164: "+998901234567" },
];

describe("selectPatientByPhoneAndName", () => {
  it("creates a patient when the phone is new", () => {
    expect(
      selectPatientByPhoneAndName(family, {
        phoneE164: "+998909999999",
        patientName: "Yangi",
      }),
    ).toEqual({ kind: "create" });
  });

  it("uses the only patient on that phone", () => {
    expect(
      selectPatientByPhoneAndName([family[0]!], {
        phoneE164: "+998901234567",
        patientName: "Boshqa ism",
      }),
    ).toEqual({ kind: "match", patient: family[0] });
  });

  it("picks the family member whose name matches", () => {
    expect(
      selectPatientByPhoneAndName(family, {
        phoneE164: "+998901234567",
        patientName: "Jasur",
      }),
    ).toEqual({ kind: "match", patient: family[1] });
  });

  it("creates a new family member when the shared phone does not match the given name", () => {
    expect(
      selectPatientByPhoneAndName(family, {
        phoneE164: "+998901234567",
        patientName: "Madina",
      }),
    ).toEqual({ kind: "create" });
  });

  it("refuses when the name matches more than one patient on the same phone", () => {
    const twins = [
      { id: "a", fullName: "Ali Karimov", phoneE164: "+998901111111" },
      { id: "b", fullName: "Ali Karimov", phoneE164: "+998901111111" },
    ];
    expect(
      selectPatientByPhoneAndName(twins, {
        phoneE164: "+998901111111",
        patientName: "Ali",
      }),
    ).toEqual({ kind: "ambiguous", names: ["Ali Karimov", "Ali Karimov"] });
  });
});
