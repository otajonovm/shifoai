import { z } from "zod";

const timeHmSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const breakRangeSchema = z.strictObject({
  start: timeHmSchema,
  end: timeHmSchema,
});
export type BreakRange = z.infer<typeof breakRangeSchema>;

export const clinicSettingsSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  doctorName: z.string().min(1),
  phoneE164: z.string().nullable(),
  address: z.string().nullable(),
  slotBufferMinutes: z.number().int().min(0).max(120),
  timezone: z.literal("Asia/Tashkent"),
});
export type ClinicSettings = z.infer<typeof clinicSettingsSchema>;

export const clinicSettingsUpdateSchema = z.strictObject({
  name: z.string().min(1).max(120),
  doctorName: z.string().min(1).max(120),
  phoneE164: z
    .string()
    .regex(/^\+998\d{9}$/)
    .nullable(),
  address: z.string().max(240).nullable(),
  slotBufferMinutes: z.number().int().min(0).max(120),
});
export type ClinicSettingsUpdate = z.infer<typeof clinicSettingsUpdateSchema>;

export const serviceSchema = z.strictObject({
  id: z.string().min(1),
  clinicId: z.string().min(1),
  name: z.string().min(1),
  durationMinutes: z.number().int().min(5).max(480),
  priceUzs: z.number().int().min(0),
  isActive: z.boolean(),
  sortOrder: z.number().int().min(0),
});
export type Service = z.infer<typeof serviceSchema>;

export const serviceCreateSchema = z.strictObject({
  name: z.string().min(1).max(120),
  durationMinutes: z.number().int().min(5).max(480),
  priceUzs: z.number().int().min(0),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).default(0),
});
export type ServiceCreate = z.infer<typeof serviceCreateSchema>;

export const serviceUpdateSchema = z.strictObject({
  name: z.string().min(1).max(120).optional(),
  durationMinutes: z.number().int().min(5).max(480).optional(),
  priceUzs: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});
export type ServiceUpdate = z.infer<typeof serviceUpdateSchema>;

export function timeToMinutes(value: string): number {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

export const workingHoursDaySchema = z
  .strictObject({
    weekday: z.number().int().min(1).max(7),
    isOpen: z.boolean(),
    startTime: timeHmSchema.nullable(),
    endTime: timeHmSchema.nullable(),
    breaks: z.array(breakRangeSchema),
  })
  .superRefine((day, ctx) => {
    if (!day.isOpen) {
      return;
    }
    if (!day.startTime || !day.endTime) {
      ctx.addIssue({
        code: "custom",
        message: "Ochiq kun uchun ish boshlanishi va tugashi majburiy.",
        path: ["startTime"],
      });
      return;
    }
    if (timeToMinutes(day.startTime) >= timeToMinutes(day.endTime)) {
      ctx.addIssue({
        code: "custom",
        message: "Ishning boshlanishi tugashidan oldin bo'lishi kerak (masalan, 09:00–18:00).",
        path: ["endTime"],
      });
    }
    for (const [index, br] of day.breaks.entries()) {
      if (timeToMinutes(br.start) >= timeToMinutes(br.end)) {
        ctx.addIssue({
          code: "custom",
          message: "Tanaffus boshi oxiridan oldin bo'lishi kerak.",
          path: ["breaks", index, "end"],
        });
        continue;
      }
      if (
        timeToMinutes(br.start) < timeToMinutes(day.startTime) ||
        timeToMinutes(br.end) > timeToMinutes(day.endTime)
      ) {
        ctx.addIssue({
          code: "custom",
          message: "Tanaffus ish vaqti ichida bo'lishi kerak.",
          path: ["breaks", index],
        });
      }
    }
  });
export type WorkingHoursDay = z.infer<typeof workingHoursDaySchema>;

export const workingHoursUpdateSchema = z
  .strictObject({
    days: z.array(workingHoursDaySchema).length(7),
  })
  .superRefine((payload, ctx) => {
    const seen = new Set<number>();
    for (const [dayIndex, day] of payload.days.entries()) {
      if (seen.has(day.weekday)) {
        ctx.addIssue({
          code: "custom",
          message: "Har bir hafta kuni faqat bir marta ko'rsatilishi kerak.",
          path: ["days", dayIndex, "weekday"],
        });
      }
      seen.add(day.weekday);

      const ranges = day.breaks
        .map((br) => ({
          start: timeToMinutes(br.start),
          end: timeToMinutes(br.end),
        }))
        .sort((a, b) => a.start - b.start);
      for (let i = 1; i < ranges.length; i += 1) {
        const prev = ranges[i - 1]!;
        const curr = ranges[i]!;
        if (curr.start < prev.end) {
          ctx.addIssue({
            code: "custom",
            message: "Tanaffuslar bir-biriga ustma-ust tushmasligi kerak.",
            path: ["days", dayIndex, "breaks"],
          });
          break;
        }
      }
    }
    for (let weekday = 1; weekday <= 7; weekday += 1) {
      if (!seen.has(weekday)) {
        ctx.addIssue({
          code: "custom",
          message: "Barcha 7 hafta kuni (1–7) majburiy.",
          path: ["days"],
        });
        break;
      }
    }
  });
export type WorkingHoursUpdate = z.infer<typeof workingHoursUpdateSchema>;

export const workingHoursListSchema = z.strictObject({
  days: z.array(workingHoursDaySchema),
});
export type WorkingHoursList = z.infer<typeof workingHoursListSchema>;
