import { expect, it } from "vitest";
import { formatTashkentDate, formatTashkentDateShort } from "./date-uz.js";

it("formats Tashkent date in Uzbek Latin without AM/PM or M12", () => {
  const label = formatTashkentDate(new Date("2026-12-17T10:00:00Z"));
  expect(label).toMatch(/Payshanba, 17-dekabr 2026 · Toshkent vaqti/);
  expect(label).not.toMatch(/M12|Thu|AM|PM/);
});

it("formats the short Tashkent date without year or timezone", () => {
  const label = formatTashkentDateShort(new Date("2026-12-17T10:00:00Z"));
  expect(label).toBe("Payshanba, 17-dekabr");
});
