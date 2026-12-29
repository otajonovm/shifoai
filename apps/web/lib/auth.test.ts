import { expect, it } from "vitest";
import { authLoginRequestSchema } from "@shifoai/schemas";

it("accepts demo doctor login identifiers", () => {
  expect(
    authLoginRequestSchema.parse({
      identifier: "doctor@shifoai.uz",
      password: "Demo1234!",
    }).identifier,
  ).toBe("doctor@shifoai.uz");
  expect(
    authLoginRequestSchema.parse({
      identifier: "+998901234567",
      password: "Demo1234!",
    }).identifier,
  ).toBe("+998901234567");
  expect(
    authLoginRequestSchema.parse({
      identifier: "doctor@shifoai.uz",
      password: "Demo1234!",
      clinicSlug: "nur",
    }).clinicSlug,
  ).toBe("nur");
});
