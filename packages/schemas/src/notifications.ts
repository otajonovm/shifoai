import { z } from "zod";

export const notificationEventTypeSchema = z.enum([
  "NEW_AI_BOOKING",
  "HANDOFF_REQUESTED",
  "EMERGENCY_103",
]);
export type NotificationEventType = z.infer<typeof notificationEventTypeSchema>;

export const notificationSettingsSchema = z.strictObject({
  doctorTelegramChatId: z.string().nullable(),
  notifyOnBooking: z.boolean(),
  notifyOnHandoff: z.boolean(),
  notifyOnEmergency: z.boolean(),
  aiEnabled: z.boolean(),
  dailyAiRunLimit: z.number().int().min(0),
});
export type NotificationSettings = z.infer<typeof notificationSettingsSchema>;

export const notificationSettingsUpdateSchema = z.strictObject({
  doctorTelegramChatId: z.string().trim().min(1).max(64).nullable().optional(),
  notifyOnBooking: z.boolean().optional(),
  notifyOnHandoff: z.boolean().optional(),
  notifyOnEmergency: z.boolean().optional(),
  aiEnabled: z.boolean().optional(),
  dailyAiRunLimit: z.number().int().min(0).max(100_000).optional(),
});
export type NotificationSettingsUpdate = z.infer<typeof notificationSettingsUpdateSchema>;

export const notificationTestResponseSchema = z.strictObject({
  status: z.enum(["sent", "skipped", "failed"]),
  message: z.string().min(1),
  deliveryId: z.string().nullable().optional(),
});
export type NotificationTestResponse = z.infer<typeof notificationTestResponseSchema>;

export const doctorBotLinkStatusSchema = z.strictObject({
  configured: z.boolean(),
  botUsername: z.string().nullable(),
  linked: z.boolean(),
  chatId: z.string().nullable(),
  deepLink: z.string().nullable(),
  expiresAt: z.string().nullable(),
});
export type DoctorBotLinkStatus = z.infer<typeof doctorBotLinkStatusSchema>;

export const doctorBotUnlinkResponseSchema = doctorBotLinkStatusSchema;
export type DoctorBotUnlinkResponse = DoctorBotLinkStatus;

export const notificationDeliverySchema = z.strictObject({
  id: z.string().min(1),
  eventType: notificationEventTypeSchema,
  channel: z.string().min(1),
  status: z.enum(["QUEUED", "SENT", "FAILED", "SKIPPED"]),
  payloadSummary: z.string(),
  attempts: z.number().int().min(0),
  lastError: z.string().nullable(),
  createdAt: z.string().min(1),
  sentAt: z.string().nullable(),
});
export type NotificationDelivery = z.infer<typeof notificationDeliverySchema>;

export const aiUsageSummarySchema = z.strictObject({
  todayRuns: z.number().int().min(0),
  todayTokens: z.number().int().min(0),
  todayEstimatedUsd: z.number().min(0),
  last30DaysRuns: z.number().int().min(0),
  last30DaysTokens: z.number().int().min(0),
  last30DaysEstimatedUsd: z.number().min(0),
  dailyAiRunLimit: z.number().int().min(0),
  aiEnabled: z.boolean(),
  recentDeliveries: z.array(notificationDeliverySchema),
});
export type AiUsageSummary = z.infer<typeof aiUsageSummarySchema>;
