import { z } from "zod";
import { authSessionSchema } from "./auth-api.js";

export const telegramWebAppAuthRequestSchema = z.strictObject({
  initData: z.string().min(1).max(8192),
});
export type TelegramWebAppAuthRequest = z.infer<typeof telegramWebAppAuthRequestSchema>;

export const telegramWebAppAuthResponseSchema = authSessionSchema;
export type TelegramWebAppAuthResponse = z.infer<typeof telegramWebAppAuthResponseSchema>;

export const doctorBotStatusSchema = z.strictObject({
  configured: z.boolean(),
  botUsername: z.string().nullable(),
  linked: z.boolean(),
  telegramChatId: z.string().nullable(),
});
export type DoctorBotStatus = z.infer<typeof doctorBotStatusSchema>;

export const doctorBotLinkTokenResponseSchema = z.strictObject({
  deepLink: z.string().url(),
  expiresAt: z.string().min(1),
});
export type DoctorBotLinkTokenResponse = z.infer<typeof doctorBotLinkTokenResponseSchema>;

export const doctorBotUnlinkResponseSchema = z.strictObject({
  ok: z.literal(true),
});
export type DoctorBotUnlinkResponse = z.infer<typeof doctorBotUnlinkResponseSchema>;

export const doctorBotWebhookAckSchema = z.strictObject({
  ok: z.literal(true),
});
export type DoctorBotWebhookAck = z.infer<typeof doctorBotWebhookAckSchema>;

export const doctorCommandLanguageSchema = z.enum(["uz", "ru"]);
export type DoctorCommandLanguage = z.infer<typeof doctorCommandLanguageSchema>;

export const doctorCommandIntentSchema = z.enum([
  "schedule_lookup",
  "free_slots",
  "patient_search",
  "conversations",
  "daily_summary",
  "create_appointment",
  "reschedule_appointment",
  "cancel_appointment",
  "update_appointment_status",
  "upsert_patient",
  "pause_ai",
  "resume_ai",
  "complete_visit",
  "settle_debt",
  "revenue_report",
  "debtors_list",
  "clarify",
  "unknown",
]);
export type DoctorCommandIntent = z.infer<typeof doctorCommandIntentSchema>;

export const doctorAppointmentStatusSchema = z.enum([
  "scheduled",
  "confirmed",
  "completed",
  "cancelled",
  "no_show",
]);
export type DoctorAppointmentStatus = z.infer<typeof doctorAppointmentStatusSchema>;

const optionalText = z.string().trim().min(1).max(240).optional();
const optionalYmd = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional();
const optionalHm = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .optional();

export const doctorCommandArgsSchema = z.object({
  date: optionalYmd,
  dateTo: optionalYmd,
  time: optionalHm,
  newDate: optionalYmd,
  newTime: optionalHm,
  patientName: optionalText,
  phone: z.string().trim().min(1).max(32).optional(),
  serviceName: optionalText,
  durationMinutes: z.number().int().min(5).max(480).optional(),
  notes: z.string().trim().max(1000).optional(),
  status: doctorAppointmentStatusSchema.optional(),
  query: optionalText,
  paidAmountUzs: z.number().int().min(0).max(1_000_000_000).optional(),
  debtAmountUzs: z.number().int().min(0).max(1_000_000_000).optional(),
  settleAmountUzs: z.number().int().min(0).max(1_000_000_000).optional(),
  clinicalNote: z.string().trim().max(1000).optional(),
  period: z.enum(["today", "week", "month"]).optional(),
});
export type DoctorCommandArgs = z.infer<typeof doctorCommandArgsSchema>;

export const doctorCommandParseSchema = z.object({
  language: doctorCommandLanguageSchema.default("uz"),
  transcript: z.string().trim().max(2000).default(""),
  intent: doctorCommandIntentSchema,
  continuesPrevious: z.boolean().optional(),
  missing: z.array(z.string().trim().min(1).max(40)).max(8).default([]),
  reply: z.string().trim().max(500).optional(),
  args: doctorCommandArgsSchema.default({}),
});
export type DoctorCommandParse = z.infer<typeof doctorCommandParseSchema>;

export const doctorCommandClarificationSchema = z.object({
  intent: doctorCommandIntentSchema,
  language: doctorCommandLanguageSchema,
  args: doctorCommandArgsSchema,
  missing: z.array(z.string().trim().min(1).max(40)).max(8),
  reason: z.enum([
    "missing_fields",
    "appointment_not_found",
    "appointment_ambiguous",
    "patient_ambiguous",
  ]),
});
export type DoctorCommandClarification = z.infer<typeof doctorCommandClarificationSchema>;

export const doctorPendingPayloadSchema = z.object({
  language: doctorCommandLanguageSchema,
  transcript: z.string().max(2000).optional(),
  intent: doctorCommandIntentSchema,
  summary: z.string().min(1).max(2000),
  clarification: doctorCommandClarificationSchema.optional(),
  createAppointment: z
    .object({
      patientId: z.string().min(1).nullable(),
      patientName: z.string().min(1),
      phoneE164: z.string().nullable(),
      serviceId: z.string().min(1),
      startsAt: z.string().min(1),
      conflict: z.boolean(),
    })
    .optional(),
  rescheduleAppointment: z
    .object({
      appointmentId: z.string().min(1),
      startsAt: z.string().min(1),
      conflict: z.boolean(),
    })
    .optional(),
  cancelAppointment: z
    .object({
      appointmentId: z.string().min(1),
    })
    .optional(),
  updateAppointmentStatus: z
    .object({
      appointmentId: z.string().min(1),
      status: doctorAppointmentStatusSchema,
    })
    .optional(),
  upsertPatient: z
    .object({
      patientId: z.string().min(1).nullable(),
      patientName: z.string().min(1),
      phoneE164: z.string().nullable(),
      notes: z.string().nullable(),
    })
    .optional(),
  conversationToggle: z
    .object({
      conversationId: z.string().min(1),
      pause: z.boolean(),
    })
    .optional(),
  completeVisit: z
    .object({
      appointmentId: z.string().min(1),
      paidAmountUzs: z.number().int().min(0),
      debtAmountUzs: z.number().int().min(0),
      clinicalNote: z.string().nullable(),
    })
    .optional(),
  settleDebt: z
    .object({
      appointmentId: z.string().min(1),
      amountUzs: z.number().int().min(0),
    })
    .optional(),
});
export type DoctorPendingPayload = z.infer<typeof doctorPendingPayloadSchema>;
