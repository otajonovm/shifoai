import { describe, expect, it } from "vitest";
import {
  bookingSourceForChannel,
  isPastStart,
  parseAppointmentStart,
  slotMatchesAvailable,
} from "./booking-rules.js";

describe("booking rules", () => {
  it("rejects a start that is already in the past", () => {
    const now = new Date("2026-12-31T10:00:00.000Z");
    expect(isPastStart(new Date("2026-12-31T09:59:00.000Z"), now)).toBe(true);
    expect(isPastStart(new Date("2026-12-31T10:00:00.000Z"), now)).toBe(false);
    expect(isPastStart(new Date("2026-12-31T10:01:00.000Z"), now)).toBe(false);
  });

  it("matches only starts that exist in the computed slot list", () => {
    const slots = [
      { startAt: "2026-12-31T04:00:00.000Z" },
      { startAt: "2026-12-31T05:00:00.000Z" },
    ];
    expect(slotMatchesAvailable(new Date("2026-12-31T04:00:00.000Z"), slots)).toBe(true);
    expect(slotMatchesAvailable(new Date("2026-12-31T04:30:00.000Z"), slots)).toBe(false);
  });

  it("maps Instagram and Telegram Business channels to appointment sources", () => {
    expect(bookingSourceForChannel("instagram")).toBe("instagram");
    expect(bookingSourceForChannel("telegram_business")).toBe("telegram_business");
    expect(bookingSourceForChannel("demo")).toBe("telegram_business");
  });

  it("rejects an unparsable start", () => {
    expect(() => parseAppointmentStart("not-a-date")).toThrow("INVALID_START");
  });
});
