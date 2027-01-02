import { z } from "zod";
import { clinicFeatureStateSchema, featureKeySchema } from "./features.js";

export const clinicPlanSchema = z.enum(["trial", "start", "pro"]);
export type ClinicPlan = z.infer<typeof clinicPlanSchema>;

export const clinicStatusSchema = z.enum(["active", "trial", "suspended"]);
export type ClinicStatus = z.infer<typeof clinicStatusSchema>;

export const adminClinicFilterSchema = z.enum(["all", "active", "trial", "suspended"]);
export type AdminClinicFilter = z.infer<typeof adminClinicFilterSchema>;

export const adminFeatureFlagsSchema = z.strictObject({
  voicePatientCreate: z.boolean(),
  notebookImport: z.boolean(),
  googleCalendarSync: z.boolean(),
  instagram: z.boolean(),
  recall: z.boolean(),
  smartCalendar: z.boolean(),
});
export type AdminFeatureFlags = z.infer<typeof adminFeatureFlagsSchema>;

export const DEFAULT_ADMIN_FEATURE_FLAGS: AdminFeatureFlags = {
  voicePatientCreate: false,
  notebookImport: false,
  googleCalendarSync: false,
  instagram: false,
  recall: true,
  smartCalendar: true,
};

export const adminUserSchema = z.strictObject({
  id: z.string().min(1),
  email: z.string().email(),
  fullName: z.string().min(1),
  role: z.literal("SUPER_ADMIN"),
});
export type AdminUser = z.infer<typeof adminUserSchema>;

export const adminPasswordLoginRequestSchema = z.strictObject({
  email: z.string().email().max(160),
  password: z.string().min(8).max(128),
});
export type AdminPasswordLoginRequest = z.infer<typeof adminPasswordLoginRequestSchema>;

export const adminPasswordLoginResponseSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("totp_required"),
    challengeToken: z.string().min(1),
  }),
  z.strictObject({
    status: z.literal("enroll_required"),
    challengeToken: z.string().min(1),
  }),
]);
export type AdminPasswordLoginResponse = z.infer<typeof adminPasswordLoginResponseSchema>;

export const adminTotpRequestSchema = z.strictObject({
  challengeToken: z.string().min(1),
  totpCode: z.string().regex(/^\d{6}$/),
});
export type AdminTotpRequest = z.infer<typeof adminTotpRequestSchema>;

export const adminEnrollStartRequestSchema = z.strictObject({
  challengeToken: z.string().min(1),
});
export type AdminEnrollStartRequest = z.infer<typeof adminEnrollStartRequestSchema>;

export const adminEnrollStartResponseSchema = z.strictObject({
  challengeToken: z.string().min(1),
  secret: z.string().min(1),
  otpauthUrl: z.string().min(1),
  qrDataUrl: z.string().min(1),
});
export type AdminEnrollStartResponse = z.infer<typeof adminEnrollStartResponseSchema>;

export const adminSessionSchema = z.strictObject({
  accessToken: z.string().min(1),
  expiresIn: z.number().int().positive(),
  admin: adminUserSchema,
});
export type AdminSession = z.infer<typeof adminSessionSchema>;

export const adminMeResponseSchema = z.strictObject({
  admin: adminUserSchema,
});
export type AdminMeResponse = z.infer<typeof adminMeResponseSchema>;

export const adminClinicListQuerySchema = z.strictObject({
  q: z.string().max(120).optional(),
  filter: adminClinicFilterSchema.optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(50).optional(),
  feature: featureKeySchema.optional(),
  featureEnabled: z.enum(["true", "false"]).optional(),
});
export type AdminClinicListQuery = z.infer<typeof adminClinicListQuerySchema>;

export const adminClinicRowSchema = z.strictObject({
  id: z.string().min(1),
  slug: z.string().min(1),
  name: z.string().min(1),
  doctorName: z.string().min(1),
  plan: clinicPlanSchema,
  status: clinicStatusSchema,
  trialDaysLeft: z.number().int().nullable(),
  aiEnabled: z.boolean(),
  monthCostUsd: z.number(),
  monthLimitUsd: z.number(),
  telegramConnected: z.boolean(),
  instagramConnected: z.boolean(),
});
export type AdminClinicRow = z.infer<typeof adminClinicRowSchema>;

export const adminClinicListResponseSchema = z.strictObject({
  items: adminClinicRowSchema.array(),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  total: z.number().int().min(0),
  kpis: z.strictObject({
    activeClinics: z.number().int().min(0),
    activeClinicsDeltaWeek: z.number().int(),
    todayCostUsd: z.number(),
    todayLimitPct: z.number(),
    monthCostUsd: z.number(),
    clinicCount: z.number().int().min(0),
    attentionCount: z.number().int().min(0),
  }),
});
export type AdminClinicListResponse = z.infer<typeof adminClinicListResponseSchema>;

export const adminCreateClinicRequestSchema = z.strictObject({
  doctorName: z.string().min(2).max(120),
  clinicName: z.string().min(2).max(120).optional(),
  login: z.string().min(3).max(160),
  plan: clinicPlanSchema,
  dailyAiUsdLimit: z.number().positive().max(1000).optional(),
  dailyAiRunLimit: z.number().int().min(0).max(100000).optional(),
});
export type AdminCreateClinicRequest = z.infer<typeof adminCreateClinicRequestSchema>;

export const adminCreateClinicResponseSchema = z.strictObject({
  clinicId: z.string().min(1),
  slug: z.string().min(1),
  login: z.string().min(1),
  oneTimePassword: z.string().min(8),
});
export type AdminCreateClinicResponse = z.infer<typeof adminCreateClinicResponseSchema>;

export const adminClinicDetailSchema = z.strictObject({
  id: z.string().min(1),
  slug: z.string().min(1),
  name: z.string().min(1),
  doctorName: z.string().min(1),
  createdAt: z.string().min(1),
  plan: clinicPlanSchema,
  status: clinicStatusSchema,
  trialEndsAt: z.string().nullable(),
  aiEnabled: z.boolean(),
  dailyAiUsdLimit: z.number(),
  monthlyAiUsdLimit: z.number(),
  dailyAiRunLimit: z.number().int(),
  dailyAiTokenLimit: z.number().int(),
  todayCostUsd: z.number(),
  monthCostUsd: z.number(),
  todayTokens: z.number().int(),
  todayRuns: z.number().int(),
  telegramConnected: z.boolean(),
  instagramConnected: z.boolean(),
  ownerTotpEnabled: z.boolean(),
  ownerActive: z.boolean(),
  features: clinicFeatureStateSchema.array(),
});
export type AdminClinicDetail = z.infer<typeof adminClinicDetailSchema>;

export const adminClinicUpdateRequestSchema = z.strictObject({
  plan: clinicPlanSchema.optional(),
  status: clinicStatusSchema.optional(),
  trialEndsAt: z.string().nullable().optional(),
  extendTrialDays: z.number().int().min(1).max(90).optional(),
  aiEnabled: z.boolean().optional(),
  dailyAiUsdLimit: z.number().positive().max(1000).optional(),
  monthlyAiUsdLimit: z.number().positive().max(100000).optional(),
  dailyAiRunLimit: z.number().int().min(0).max(100000).optional(),
  dailyAiTokenLimit: z.number().int().min(0).max(100_000_000).optional(),
});
export type AdminClinicUpdateRequest = z.infer<typeof adminClinicUpdateRequestSchema>;

export const adminSupportActionSchema = z.enum([
  "reset_password",
  "unlock_account",
  "reset_2fa",
  "unlink_telegram",
]);
export type AdminSupportAction = z.infer<typeof adminSupportActionSchema>;

export const adminSupportRequestSchema = z.strictObject({
  action: adminSupportActionSchema,
  reason: z.string().min(10).max(500),
  doctorConsented: z.literal(true),
});
export type AdminSupportRequest = z.infer<typeof adminSupportRequestSchema>;

export const adminSupportResponseSchema = z.strictObject({
  ok: z.literal(true),
  oneTimePassword: z.string().min(8).optional(),
});
export type AdminSupportResponse = z.infer<typeof adminSupportResponseSchema>;

export const adminSystemStatusSchema = z.strictObject({
  updatedAt: z.string().min(1),
  telegramWebhook: z.strictObject({
    successPct: z.number(),
    connected: z.boolean(),
  }),
  queues: z.strictObject({
    waiting: z.number().int().min(0),
    failed: z.number().int().min(0),
  }),
  errors24h: z.strictObject({
    count: z.number().int().min(0),
    retried: z.number().int().min(0),
  }),
  aiErrors24h: z.number().int().min(0),
  instagramPoll: z.strictObject({
    enabled: z.boolean(),
    connectedClinics: z.number().int().min(0),
    lastWebhookAt: z.string().nullable(),
  }),
  recentErrors: z
    .strictObject({
      id: z.string().min(1),
      createdAt: z.string().min(1),
      source: z.string().min(1),
      clinicName: z.string().nullable(),
      summary: z.string().min(1),
      status: z.string().min(1),
      retryable: z.boolean(),
      queueName: z.string().nullable(),
      jobId: z.string().nullable(),
    })
    .array(),
  recentAudit: z
    .strictObject({
      id: z.string().min(1),
      createdAt: z.string().min(1),
      adminName: z.string().min(1),
      clinicName: z.string().nullable(),
      action: z.string().min(1),
      reason: z.string(),
    })
    .array(),
});
export type AdminSystemStatus = z.infer<typeof adminSystemStatusSchema>;

export const adminRetryJobRequestSchema = z.strictObject({
  queueName: z.string().min(1).max(80),
  jobId: z.string().min(1).max(120),
});
export type AdminRetryJobRequest = z.infer<typeof adminRetryJobRequestSchema>;
