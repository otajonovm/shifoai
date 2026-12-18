import { z } from "zod";

export const telegramConnectionStatusSchema = z.enum([
  "connected",
  "disconnected",
  "disabled",
]);
export type TelegramConnectionStatus = z.infer<typeof telegramConnectionStatusSchema>;

export const telegramBusinessConnectionIdSchema = z
  .string()
  .trim()
  .min(1, "business_connection_id kiriting.")
  .max(256, "business_connection_id juda uzun.")
  .regex(/^[A-Za-z0-9_.=:+/-]+$/, "business_connection_id noto'g'ri.")
  .refine((value) => !value.startsWith("pending_"), "Haqiqiy business_connection_id kiriting.");

export const telegramLinkRequestSchema = z.strictObject({
  businessConnectionId: telegramBusinessConnectionIdSchema,
});
export type TelegramLinkRequest = z.infer<typeof telegramLinkRequestSchema>;

export const telegramAccountSchema = z.strictObject({
  telegramUserId: z.string().min(1),
  username: z.string().nullable(),
  displayName: z.string().nullable(),
});
export type TelegramAccount = z.infer<typeof telegramAccountSchema>;

export const telegramPendingLinkSchema = z.strictObject({
  code: z.string().min(1),
  expiresAt: z.string().min(1),
  deepLink: z.string().nullable(),
});
export type TelegramPendingLink = z.infer<typeof telegramPendingLinkSchema>;

export const telegramConnectionSchema = z.strictObject({
  status: telegramConnectionStatusSchema,
  businessConnectionId: z.string().nullable(),
  businessConnectionSummary: z.string().nullable(),
  botConfigured: z.boolean(),
  botUsername: z.string().nullable(),
  webhookPath: z.string().min(1),
  webhookUrl: z.string().nullable(),
  account: telegramAccountSchema.nullable(),
  isEnabled: z.boolean().nullable(),
  canReply: z.boolean().nullable(),
  lastSyncedAt: z.string().nullable(),
  doctorLinked: z.boolean(),
  pendingLink: telegramPendingLinkSchema.nullable(),
});
export type TelegramConnection = z.infer<typeof telegramConnectionSchema>;

export const telegramConnectTokenResponseSchema = z.strictObject({
  code: z.string().min(1),
  deepLink: z.string().nullable(),
  expiresAt: z.string().min(1),
  botUsername: z.string().nullable(),
});
export type TelegramConnectTokenResponse = z.infer<typeof telegramConnectTokenResponseSchema>;

export const telegramConnectionTestSchema = z.strictObject({
  ok: z.boolean(),
  mode: z.enum(["live", "demo"]),
  botUsername: z.string().nullable(),
  businessConnectionOk: z.boolean().nullable(),
  status: telegramConnectionStatusSchema,
  message: z.string().min(1),
});
export type TelegramConnectionTest = z.infer<typeof telegramConnectionTestSchema>;
