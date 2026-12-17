import { describe, expect, it } from "vitest";
import { assertClinicId } from "./clinic-id.js";

describe("assertClinicId", () => {
  it("accepts cuid and uuid shaped ids", () => {
    expect(assertClinicId("clinic01")).toBe("clinic01");
    expect(assertClinicId("ck1234567890abcdef")).toBe("ck1234567890abcdef");
    expect(assertClinicId("11111111-2222-4333-8444-555555555555")).toBe(
      "11111111-2222-4333-8444-555555555555",
    );
  });

  it("rejects blank, short, and phone-shaped values", () => {
    expect(() => assertClinicId("")).toThrow("Invalid clinic id");
    expect(() => assertClinicId("short")).toThrow("Invalid clinic id");
    expect(() => assertClinicId("clinic 01")).toThrow("Invalid clinic id");
    expect(() => assertClinicId("+998901112233")).toThrow("Invalid clinic id");
  });
});
