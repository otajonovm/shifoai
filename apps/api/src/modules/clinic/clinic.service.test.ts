import { expect, it } from "vitest";
import { workingHoursUpdateSchema } from "@shifoai/schemas";

it("accepts a full week working-hours payload", () => {
  const days = [
    { weekday: 1, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "13:00", end: "14:00" }] },
    { weekday: 2, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "13:00", end: "14:00" }] },
    { weekday: 3, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "13:00", end: "14:00" }] },
    { weekday: 4, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "13:00", end: "14:00" }] },
    { weekday: 5, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "12:30", end: "14:30" }] },
    { weekday: 6, isOpen: true, startTime: "09:00", endTime: "15:00", breaks: [{ start: "13:00", end: "14:00" }] },
    { weekday: 7, isOpen: false, startTime: null, endTime: null, breaks: [] },
  ];
  expect(workingHoursUpdateSchema.parse({ days }).days[4]?.breaks[0]?.start).toBe("12:30");
});
