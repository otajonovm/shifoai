import { z } from "zod";

export const auditActorTypeSchema = z.enum(["doctor", "ai", "system", "support"]);
export type AuditActorType = z.infer<typeof auditActorTypeSchema>;

export const appointmentStatusSchema = z.enum([
  "scheduled",
  "confirmed",
  "completed",
  "cancelled",
  "no_show",
]);
export type AppointmentStatus = z.infer<typeof appointmentStatusSchema>;

const e164PhoneSchema = z.string().regex(/^\+[1-9]\d{7,14}$/);

export const patientSchema = z.strictObject({
  id: z.string().min(1),
  clinicId: z.string().min(1),
  branchId: z.string().min(1).nullable(),
  fullName: z.string().min(1),
  phoneE164: e164PhoneSchema.nullable(),
  mergedIntoId: z.string().min(1).nullable(),
  mergedAt: z.string().min(1).nullable(),
});
export type PatientRecord = z.infer<typeof patientSchema>;

export const appointmentSchema = z.strictObject({
  id: z.string().min(1),
  clinicId: z.string().min(1),
  branchId: z.string().min(1).nullable(),
  patientId: z.string().min(1),
  startsAt: z.string().min(1),
  endsAt: z.string().min(1).nullable(),
  status: appointmentStatusSchema,
});
export type AppointmentRecord = z.infer<typeof appointmentSchema>;

export const patientDraftSchema = z.strictObject({
  id: z.string().min(1),
  clinicId: z.string().min(1),
  branchId: z.string().min(1).nullable(),
  patientId: z.string().min(1).nullable(),
  source: z.string().min(1),
});
export type PatientDraftRecord = z.infer<typeof patientDraftSchema>;

export const healthResponseSchema = z.strictObject({
  status: z.literal("ok"),
  service: z.enum(["api", "worker"]),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const webhookAckSchema = z.strictObject({
  accepted: z.literal(true),
});
export type WebhookAck = z.infer<typeof webhookAckSchema>;
