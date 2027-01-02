import { z } from "zod";
import { clinicRoleSchema } from "./auth.js";

export const authLoginRequestSchema = z.strictObject({
  identifier: z.string().min(3).max(160),
  password: z.string().min(8).max(128),
  clinicSlug: z.string().min(1).max(80).optional(),
});
export type AuthLoginRequest = z.infer<typeof authLoginRequestSchema>;

export const authUserSchema = z.strictObject({
  id: z.string().min(1),
  clinicId: z.string().min(1),
  role: clinicRoleSchema,
  fullName: z.string().min(1),
  email: z.string().nullable(),
  phoneE164: z.string().nullable(),
});
export type AuthUser = z.infer<typeof authUserSchema>;

export const authSessionSchema = z.strictObject({
  accessToken: z.string().min(1),
  expiresIn: z.number().int().positive(),
  user: authUserSchema,
});
export type AuthSession = z.infer<typeof authSessionSchema>;

export const authMeResponseSchema = z.strictObject({
  user: authUserSchema,
});
export type AuthMeResponse = z.infer<typeof authMeResponseSchema>;

export const authLogoutResponseSchema = z.strictObject({
  ok: z.literal(true),
});
export type AuthLogoutResponse = z.infer<typeof authLogoutResponseSchema>;

export const authChangePasswordRequestSchema = z.strictObject({
  currentPassword: z.string().min(8).max(128),
  newPassword: z.string().min(8).max(128),
});
export type AuthChangePasswordRequest = z.infer<typeof authChangePasswordRequestSchema>;

export const authChangePasswordResponseSchema = z.strictObject({
  ok: z.literal(true),
});
export type AuthChangePasswordResponse = z.infer<typeof authChangePasswordResponseSchema>;

export const authProvidersResponseSchema = z.strictObject({
  google: z.boolean(),
  telegram: z.boolean(),
  telegramBotUsername: z.string().min(1).nullable(),
});
export type AuthProvidersResponse = z.infer<typeof authProvidersResponseSchema>;

export const telegramLoginWidgetRequestSchema = z.strictObject({
  id: z.union([z.number().int().positive(), z.string().regex(/^\d+$/)]),
  first_name: z.string().max(128).optional(),
  last_name: z.string().max(128).optional(),
  username: z.string().max(64).optional(),
  photo_url: z.string().max(500).optional(),
  auth_date: z.union([z.number().int().positive(), z.string().regex(/^\d+$/)]),
  hash: z.string().regex(/^[0-9a-fA-F]{64}$/),
  clinicSlug: z.string().min(1).max(80).optional(),
});
export type TelegramLoginWidgetRequest = z.infer<typeof telegramLoginWidgetRequestSchema>;

export const telegramWebLoginStartResponseSchema = z.strictObject({
  token: z.string().min(16),
  deepLink: z.string().url(),
  expiresAt: z.string().min(1),
});
export type TelegramWebLoginStartResponse = z.infer<typeof telegramWebLoginStartResponseSchema>;

export const telegramWebLoginStatusQuerySchema = z.strictObject({
  token: z.string().min(16).max(128),
});
export type TelegramWebLoginStatusQuery = z.infer<typeof telegramWebLoginStatusQuerySchema>;

export const telegramWebLoginStatusResponseSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("pending") }),
  z.strictObject({
    status: z.literal("ready"),
    session: authSessionSchema,
  }),
  z.strictObject({
    status: z.literal("rejected"),
    message: z.string().min(1),
  }),
]);
export type TelegramWebLoginStatusResponse = z.infer<typeof telegramWebLoginStatusResponseSchema>;

export const oauthExchangeRequestSchema = z.strictObject({
  code: z.string().min(16).max(128),
  clinicSlug: z.string().min(1).max(80).optional(),
});
export type OauthExchangeRequest = z.infer<typeof oauthExchangeRequestSchema>;

export const googleLinkStartResponseSchema = z.strictObject({
  url: z.string().url(),
});
export type GoogleLinkStartResponse = z.infer<typeof googleLinkStartResponseSchema>;

export const authMethodsResponseSchema = z.strictObject({
  password: z.boolean(),
  google: z.strictObject({
    linked: z.boolean(),
    available: z.boolean(),
  }),
  telegram: z.strictObject({
    linked: z.boolean(),
    available: z.boolean(),
    botUsername: z.string().min(1).nullable(),
  }),
});
export type AuthMethodsResponse = z.infer<typeof authMethodsResponseSchema>;

export const authUnlinkResponseSchema = z.strictObject({
  ok: z.literal(true),
});
export type AuthUnlinkResponse = z.infer<typeof authUnlinkResponseSchema>;
