import { z } from "zod";

export const clinicRoleSchema = z.enum(["OWNER", "DOCTOR", "RECEPTIONIST"]);
export type ClinicRole = z.infer<typeof clinicRoleSchema>;

export const platformRoleSchema = z.literal("SUPER_ADMIN");
export type PlatformRole = z.infer<typeof platformRoleSchema>;

export const tenantAmrSchema = z.enum(["password", "tg", "google", "telegram_login"]);
export type TenantAmr = z.infer<typeof tenantAmrSchema>;

export const adminAmrSchema = z.literal("password_totp");
export type AdminAmr = z.infer<typeof adminAmrSchema>;

export const tenantJwtPayloadSchema = z.strictObject({
  sub: z.string().min(1),
  clinic_id: z.string().min(1),
  role: clinicRoleSchema,
  amr: tenantAmrSchema,
  aud: z.literal("tenant"),
});
export type TenantJwtPayload = z.infer<typeof tenantJwtPayloadSchema>;

export const adminJwtPayloadSchema = z.strictObject({
  sub: z.string().min(1),
  role: platformRoleSchema,
  amr: adminAmrSchema,
  aud: z.literal("admin"),
});
export type AdminJwtPayload = z.infer<typeof adminJwtPayloadSchema>;

export const accessJwtPayloadSchema = z.discriminatedUnion("aud", [
  tenantJwtPayloadSchema,
  adminJwtPayloadSchema,
]);
export type AccessJwtPayload = z.infer<typeof accessJwtPayloadSchema>;

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const TELEGRAM_INIT_DATA_MAX_AGE_SECONDS = 60 * 60;
export const TELEGRAM_LOGIN_MAX_AGE_SECONDS = 24 * 60 * 60;
export const AUTH_NOT_CONNECTED_MESSAGE =
  "Bu akkaunt ShifoAI’ga ulanmagan. Administrator bilan bog‘laning.";
export const PASSWORD_HASH_ALGORITHM = "argon2id" as const;

export const refreshCookiePolicySchema = z.strictObject({
  name: z.literal("shifo_refresh"),
  httpOnly: z.literal(true),
  secure: z.literal(true),
  sameSite: z.literal("strict"),
  path: z.literal("/api/v1/auth"),
});
export type RefreshCookiePolicy = z.infer<typeof refreshCookiePolicySchema>;

export const REFRESH_COOKIE_POLICY = refreshCookiePolicySchema.parse({
  name: "shifo_refresh",
  httpOnly: true,
  secure: true,
  sameSite: "strict",
  path: "/api/v1/auth",
});

export const adminRefreshCookiePolicySchema = z.strictObject({
  name: z.literal("shifo_admin_refresh"),
  httpOnly: z.literal(true),
  secure: z.literal(true),
  sameSite: z.literal("strict"),
  path: z.literal("/api/v1/admin/auth"),
});
export type AdminRefreshCookiePolicy = z.infer<typeof adminRefreshCookiePolicySchema>;

export const ADMIN_REFRESH_COOKIE_POLICY = adminRefreshCookiePolicySchema.parse({
  name: "shifo_admin_refresh",
  httpOnly: true,
  secure: true,
  sameSite: "strict",
  path: "/api/v1/admin/auth",
});

export const passwordLoginRequestSchema = z.strictObject({
  identifier: z.string().min(3),
  password: z.string().min(8),
  totpCode: z.string().regex(/^\d{6}$/).optional(),
});
export type PasswordLoginRequest = z.infer<typeof passwordLoginRequestSchema>;

export const adminLoginRequestSchema = z.strictObject({
  email: z.string().min(3),
  password: z.string().min(8),
  totpCode: z.string().regex(/^\d{6}$/),
});
export type AdminLoginRequest = z.infer<typeof adminLoginRequestSchema>;

export function tenantAccessClaims(input: {
  sub: string;
  clinicId: string;
  role: ClinicRole;
  amr: TenantAmr;
}): TenantJwtPayload {
  return tenantJwtPayloadSchema.parse({
    sub: input.sub,
    clinic_id: input.clinicId,
    role: input.role,
    amr: input.amr,
    aud: "tenant",
  });
}

export function adminAccessClaims(input: { sub: string }): AdminJwtPayload {
  return adminJwtPayloadSchema.parse({
    sub: input.sub,
    role: "SUPER_ADMIN",
    amr: "password_totp",
    aud: "admin",
  });
}

export function parseAccessTokenClaims(payload: unknown): AccessJwtPayload {
  return accessJwtPayloadSchema.parse(payload);
}
