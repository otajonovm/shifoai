import { expect, it } from "vitest";
import {
  clinicSettingsUpdateSchema,
  serviceCreateSchema,
  workingHoursUpdateSchema,
} from "./clinic.js";

function weekDays(
  override?: Partial<{
    startTime: string | null;
    endTime: string | null;
    breaks: Array<{ start: string; end: string }>;
    isOpen: boolean;
  }>,
) {
  return Array.from({ length: 7 }, (_, index) => {
    const weekday = index + 1;
    if (weekday === 7) {
      return {
        weekday,
        isOpen: false,
        startTime: null,
        endTime: null,
        breaks: [],
      };
    }
    return {
      weekday,
      isOpen: override?.isOpen ?? true,
      startTime: override?.startTime ?? "09:00",
      endTime: override?.endTime ?? "18:00",
      breaks:
        override?.breaks ??
        (weekday === 5
          ? [{ start: "12:30", end: "14:30" }]
          : [{ start: "13:00", end: "14:00" }]),
    };
  });
}

it("accepts clinic settings updates for a solo dental cabinet", () => {
  const parsed = clinicSettingsUpdateSchema.parse({
    name: "Nur Dental",
    doctorName: "Dr. Aziz Karimov",
    phoneE164: "+998901234567",
    address: "Toshkent, Chilonzor",
    slotBufferMinutes: 5,
  });
  expect(parsed.name).toBe("Nur Dental");
});

it("requires seven weekday rows for working hours", () => {
  const days = weekDays();
  expect(workingHoursUpdateSchema.parse({ days }).days).toHaveLength(7);
  expect(() => workingHoursUpdateSchema.parse({ days: days.slice(0, 6) })).toThrow();
});

it("rejects open day when startTime is not before endTime", () => {
  const days = weekDays({ startTime: "09:00", endTime: "08:00" });
  const result = workingHoursUpdateSchema.safeParse({ days });
  expect(result.success).toBe(false);
  if (!result.success) {
    expect(result.error.issues.some((issue) => issue.message.includes("boshlanishi"))).toBe(
      true,
    );
  }
});

it("rejects break outside working hours", () => {
  const days = weekDays({
    startTime: "09:00",
    endTime: "18:00",
    breaks: [{ start: "08:00", end: "09:30" }],
  });
  const result = workingHoursUpdateSchema.safeParse({ days });
  expect(result.success).toBe(false);
  if (!result.success) {
    expect(result.error.issues.some((issue) => issue.message.includes("ish vaqti ichida"))).toBe(
      true,
    );
  }
});

it("rejects break when start is not before end", () => {
  const days = weekDays({
    breaks: [{ start: "14:00", end: "13:00" }],
  });
  const result = workingHoursUpdateSchema.safeParse({ days });
  expect(result.success).toBe(false);
  if (!result.success) {
    expect(result.error.issues.some((issue) => issue.message.includes("Tanaffus boshi"))).toBe(
      true,
    );
  }
});

it("rejects duplicate weekdays and overlapping breaks", () => {
  const days = weekDays({
    breaks: [
      { start: "12:00", end: "13:00" },
      { start: "12:30", end: "13:30" },
    ],
  });
  const overlap = workingHoursUpdateSchema.safeParse({ days });
  expect(overlap.success).toBe(false);

  const dup = weekDays();
  dup[1] = { ...dup[1]!, weekday: 1 };
  const dupResult = workingHoursUpdateSchema.safeParse({ days: dup });
  expect(dupResult.success).toBe(false);
});

it("applies service create defaults", () => {
  const service = serviceCreateSchema.parse({
    name: "Konsultatsiya",
    durationMinutes: 20,
    priceUzs: 100_000,
  });
  expect(service.isActive).toBe(true);
  expect(service.sortOrder).toBe(0);
});
