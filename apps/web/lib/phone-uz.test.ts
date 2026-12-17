import { expect, it } from "vitest";
import { formatUzPhoneDisplay, isValidUzPhone, normalizeUzPhoneInput } from "./phone-uz.js";
import { greetingName } from "./patient-greeting.js";

it("formats Uzbekistan phones for display", () => {
  expect(formatUzPhoneDisplay("+998901234567")).toBe("+998 90 123 45 67");
});

it("normalizes local phone input to E.164", () => {
  expect(normalizeUzPhoneInput("901234567")).toBe("+998901234567");
  expect(isValidUzPhone("+998901234567")).toBe(true);
});

it("keeps Dr. in greeting name", () => {
  expect(greetingName("Dr. Aziz Karimov")).toBe("Dr. Aziz");
});
