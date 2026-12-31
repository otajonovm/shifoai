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
