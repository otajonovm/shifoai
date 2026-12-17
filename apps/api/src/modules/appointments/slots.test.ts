import { expect, it } from "vitest";
import {
  generateSlots,
  tashkentDateTime,
  tashkentWeekday,
  tashkentYmd,
} from "./slots.js";

const week: Array<{
  weekday: number;
  isOpen: boolean;
  startTime: string | null;
  endTime: string | null;
  breaks: Array<{ start: string; end: string }>;
}> = [
  { weekday: 1, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "13:00", end: "14:00" }] },
  { weekday: 2, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "13:00", end: "14:00" }] },
  { weekday: 3, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "13:00", end: "14:00" }] },
  { weekday: 4, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "13:00", end: "14:00" }] },
  { weekday: 5, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "12:30", end: "14:30" }] },
  { weekday: 6, isOpen: true, startTime: "09:00", endTime: "15:00", breaks: [{ start: "13:00", end: "14:00" }] },
  { weekday: 7, isOpen: false, startTime: null, endTime: null, breaks: [] },
];

it("returns no slots on a closed day", () => {
  // 2026-12-20 is Sunday
  expect(tashkentWeekday("2026-12-20")).toBe(7);
  expect(
    generateSlots({
      dateYmd: "2026-12-20",
      durationMinutes: 30,
      bufferMinutes: 5,
      workingHours: week,
      busy: [],
      now: new Date("2026-12-01T00:00:00+05:00"),
    }),
  ).toEqual([]);
});

it("respects duration + buffer and skips lunch break", () => {
  const slots = generateSlots({
    dateYmd: "2026-12-15", // Tuesday
    durationMinutes: 30,
    bufferMinutes: 5,
    workingHours: week,
    busy: [],
    now: new Date("2026-12-01T00:00:00+05:00"),
  });
  expect(slots[0]?.startAt).toBe(tashkentDateTime("2026-12-15", "09:00").toISOString());
  // No slot that starts inside 13:00-14:00 Tashkent
  for (const slot of slots) {
    const local = new Date(slot.startAt).toLocaleTimeString("en-GB", {
      timeZone: "Asia/Tashkent",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    const [h, m] = local.split(":").map(Number);
    const mins = h * 60 + m;
    expect(mins < 13 * 60 || mins >= 14 * 60).toBe(true);
  }
});

it("excludes overlapping busy intervals including buffer", () => {
  const busyStart = tashkentDateTime("2026-12-15", "09:00").getTime();
  const busyEnd = busyStart + 35 * 60_000; // 30 duration + 5 buffer
  const slots = generateSlots({
    dateYmd: "2026-12-15",
    durationMinutes: 30,
    bufferMinutes: 5,
    workingHours: week,
    busy: [{ startMs: busyStart, endMs: busyEnd }],
    now: new Date("2026-12-01T00:00:00+05:00"),
  });
  expect(slots[0]?.startAt).toBe(tashkentDateTime("2026-12-15", "09:35").toISOString());
});

it("skips past times for today", () => {
  const today = tashkentYmd(new Date("2026-12-15T11:00:00+05:00"));
  expect(today).toBe("2026-12-15");
  const slots = generateSlots({
    dateYmd: today,
    durationMinutes: 30,
    bufferMinutes: 5,
    workingHours: week,
    busy: [],
    now: new Date("2026-12-15T11:00:00+05:00"),
  });
  expect(slots.every((s) => new Date(s.startAt).getTime() >= Date.parse("2026-12-15T11:00:00+05:00"))).toBe(
    true,
  );
});
