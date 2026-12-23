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

export const instagramConnectionStatusSchema = z.enum(["connected", "disconnected", "error"]);
export type InstagramConnectionStatus = z.infer<typeof instagramConnectionStatusSchema>;

export const instagramConnectionSchema = z.strictObject({
  configured: z.boolean(),
  webhookUrl: z.string().nullable(),
  redirectUri: z.string().min(1),
  connected: z.boolean(),
  isEnabled: z.boolean(),
  username: z.string().nullable(),
  igAccountId: z.string().nullable(),
  tokenExpiresAt: z.string().nullable(),
  lastWebhookAt: z.string().nullable(),
  status: instagramConnectionStatusSchema,
  displayName: z.string().nullable(),
  webhookSubscribed: z.boolean(),
  webhookSubscriptionError: z.string().nullable().optional(),
});
export type InstagramConnection = z.infer<typeof instagramConnectionSchema>;

export const instagramConnectUrlSchema = z.strictObject({
  url: z.string().url(),
});
export type InstagramConnectUrl = z.infer<typeof instagramConnectUrlSchema>;

export const instagramToggleSchema = z.strictObject({
  isEnabled: z.boolean(),
});
export type InstagramToggle = z.infer<typeof instagramToggleSchema>;

export const instagramSubscribedAppSchema = z.strictObject({
  id: z.string().optional(),
  name: z.string().optional(),
  subscribed_fields: z.array(z.string()).optional(),
});
export type InstagramSubscribedApp = z.infer<typeof instagramSubscribedAppSchema>;

export const instagramConnectionTestProfileSchema = z.strictObject({
  igAccountId: z.string().min(1),
  username: z.string().nullable(),
  displayName: z.string().nullable(),
});
export type InstagramConnectionTestProfile = z.infer<typeof instagramConnectionTestProfileSchema>;

export const instagramGraphDiagnosticErrorSchema = z.strictObject({
  code: z.number().nullable(),
  error_subcode: z.number().nullable(),
  message: z.string().min(1),
});
export type InstagramGraphDiagnosticError = z.infer<typeof instagramGraphDiagnosticErrorSchema>;

export const instagramTokenDebugGranularScopeSchema = z.strictObject({
  scope: z.string().min(1),
  targetIdsCount: z.number().int().nonnegative(),
});
export type InstagramTokenDebugGranularScope = z.infer<typeof instagramTokenDebugGranularScopeSchema>;

export const instagramTokenDebugSchema = z.strictObject({
  ok: z.boolean(),
  isValid: z.boolean().nullable(),
  type: z.string().nullable(),
  scopes: z.array(z.string()),
  granularScopes: z.array(instagramTokenDebugGranularScopeSchema),
  expiresAt: z.string().nullable(),
  dataAccessExpiresAt: z.string().nullable(),
  error: instagramGraphDiagnosticErrorSchema.nullable(),
});
export type InstagramTokenDebug = z.infer<typeof instagramTokenDebugSchema>;

export const instagramConversationsCheckSchema = z.strictObject({
  ok: z.boolean(),
  count: z.number().int().nonnegative().nullable(),
  latestUpdatedTime: z.string().nullable(),
  error: instagramGraphDiagnosticErrorSchema.nullable(),
});
export type InstagramConversationsCheck = z.infer<typeof instagramConversationsCheckSchema>;

export const instagramAccountCheckSchema = z.strictObject({
  ok: z.boolean(),
  accountType: z.string().nullable(),
  error: instagramGraphDiagnosticErrorSchema.nullable(),
});
export type InstagramAccountCheck = z.infer<typeof instagramAccountCheckSchema>;

export const instagramConnectionTestSchema = z.strictObject({
  ok: z.boolean(),
  username: z.string().nullable(),
  igAccountId: z.string().nullable(),
  status: instagramConnectionStatusSchema,
  message: z.string().min(1),
  profile: instagramConnectionTestProfileSchema.nullable(),
  webhookSubscribed: z.boolean(),
  subscribedApps: z.array(instagramSubscribedAppSchema),
  subscriptionError: z.string().nullable(),
  tokenDebug: instagramTokenDebugSchema.nullable(),
  conversationsCheck: instagramConversationsCheckSchema.nullable(),
  accountCheck: instagramAccountCheckSchema.nullable(),
});
export type InstagramConnectionTest = z.infer<typeof instagramConnectionTestSchema>;

export const telegramConnectionTestSchema = z.strictObject({
  ok: z.boolean(),
  mode: z.enum(["live", "demo"]),
  botUsername: z.string().nullable(),
  businessConnectionOk: z.boolean().nullable(),
  status: telegramConnectionStatusSchema,
  message: z.string().min(1),
});
export type TelegramConnectionTest = z.infer<typeof telegramConnectionTestSchema>;
