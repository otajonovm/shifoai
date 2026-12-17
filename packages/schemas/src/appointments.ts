import { z } from "zod";

/** UI / PR-2 appointment statuses (Uzbek Latin keys). */
export const appointmentUiStatusSchema = z.enum([
  "yangi",
  "tasdiqlangan",
  "kutilmoqda",
  "keldi",
  "kelmadi",
  "bekor",
]);
export type AppointmentUiStatus = z.infer<typeof appointmentUiStatusSchema>;

export const appointmentSourceSchema = z.enum([
  "manual",
  "telegram_business",
  "instagram",
  "whatsapp",
  "import",
]);
export type AppointmentSource = z.infer<typeof appointmentSourceSchema>;

export const appointmentSchema = z.strictObject({
  id: z.string().min(1),
  clinicId: z.string().min(1),
  patientId: z.string().min(1),
  serviceId: z.string().min(1).nullable(),
  startAt: z.string().min(1),
  endAt: z.string().min(1).nullable(),
  status: appointmentUiStatusSchema,
  source: appointmentSourceSchema,
  notes: z.string().nullable(),
});
export type Appointment = z.infer<typeof appointmentSchema>;

/** Legacy alias. */
export type AppointmentRecord = Appointment;
