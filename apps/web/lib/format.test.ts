import { expect, it } from "vitest";
import { formatTimezone, formatUzs } from "./format.js";

it("formats prices with narrow no-break spaces", () => {
  expect(formatUzs(100000)).toBe("100\u202F000\u202Fso'm");
  expect(formatUzs(0)).toBe("0\u202Fso'm");
  expect(formatUzs(1250000)).toBe("1\u202F250\u202F000\u202Fso'm");
});

it("shows a friendly Tashkent timezone label", () => {
  expect(formatTimezone("Asia/Tashkent")).toBe("Toshkent (UTC+5)");
  expect(formatTimezone("Europe/Paris")).toBe("Europe/Paris");
});
