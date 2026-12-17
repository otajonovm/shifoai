import { expect, it } from "vitest";
import { workingHoursUpdateSchema } from "@shifoai/schemas";

const validWeek = [
  { weekday: 1, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "13:00", end: "14:00" }] },
  { weekday: 2, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "13:00", end: "14:00" }] },
  { weekday: 3, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "13:00", end: "14:00" }] },
  { weekday: 4, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "13:00", end: "14:00" }] },
  { weekday: 5, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "12:30", end: "14:30" }] },
  { weekday: 6, isOpen: true, startTime: "09:00", endTime: "15:00", breaks: [{ start: "13:00", end: "14:00" }] },
  { weekday: 7, isOpen: false, startTime: null, endTime: null, breaks: [] },
];

it("accepts a full week working-hours payload", () => {
  expect(workingHoursUpdateSchema.parse({ days: validWeek }).days[4]?.breaks[0]?.start).toBe(
    "12:30",
  );
});

it("rejects inverted open hours like 09:00-08:00", () => {
  const days = validWeek.map((day, index) =>
    index === 0 ? { ...day, startTime: "09:00", endTime: "08:00" } : day,
  );
  const result = workingHoursUpdateSchema.safeParse({ days });
  expect(result.success).toBe(false);
  if (!result.success) {
    expect(result.error.issues[0]?.message).toMatch(/boshlanishi/);
  }
});
