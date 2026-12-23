import { describe, expect, it } from "vitest";
import { INVALID_BOOKING_PHONE_ERROR, normalizeAiBookingPhone } from "./phone.js";

describe("normalizeAiBookingPhone", () => {
  it("normalizes Uzbekistan local and formatted numbers", () => {
    expect(normalizeAiBookingPhone("901234567")).toEqual({ ok: true, phone: "+998901234567" });
    expect(normalizeAiBookingPhone("90 123 45 67")).toEqual({ ok: true, phone: "+998901234567" });
    expect(normalizeAiBookingPhone("998901234567")).toEqual({ ok: true, phone: "+998901234567" });
    expect(normalizeAiBookingPhone("+998 90 123 45 67")).toEqual({
      ok: true,
      phone: "+998901234567",
    });
    expect(normalizeAiBookingPhone("+998901234567")).toEqual({ ok: true, phone: "+998901234567" });
    expect(normalizeAiBookingPhone("0901234567")).toEqual({ ok: true, phone: "+998901234567" });
  });

  it("accepts already-international + numbers with 9 to 15 digits", () => {
    expect(normalizeAiBookingPhone("+12025550123")).toEqual({ ok: true, phone: "+12025550123" });
  });

  it("rejects malformed digit strings instead of inventing a country code", () => {
    expect(normalizeAiBookingPhone("3773723773")).toEqual({
      ok: false,
      error: INVALID_BOOKING_PHONE_ERROR,
    });
    expect(normalizeAiBookingPhone("12345")).toEqual({
      ok: false,
      error: INVALID_BOOKING_PHONE_ERROR,
    });
    expect(normalizeAiBookingPhone("")).toEqual({
      ok: false,
      error: INVALID_BOOKING_PHONE_ERROR,
    });
  });
});
