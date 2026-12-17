import { expect, it } from "vitest";
import {
  clinicSettingsUpdateSchema,
  serviceCreateSchema,
  workingHoursUpdateSchema,
} from "./clinic.js";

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
  const days = Array.from({ length: 7 }, (_, index) => ({
    weekday: index + 1,
    isOpen: index < 6,
    startTime: index < 6 ? "09:00" : null,
    endTime: index < 6 ? "18:00" : null,
    breaks: index === 4 ? [{ start: "12:30", end: "14:30" }] : [{ start: "13:00", end: "14:00" }],
  }));
  days[6] = {
    weekday: 7,
    isOpen: false,
    startTime: null,
    endTime: null,
    breaks: [],
  };
  expect(workingHoursUpdateSchema.parse({ days }).days).toHaveLength(7);
  expect(() => workingHoursUpdateSchema.parse({ days: days.slice(0, 6) })).toThrow();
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
