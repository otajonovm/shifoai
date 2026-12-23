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
