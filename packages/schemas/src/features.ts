import { z } from "zod";
const clinicPlanSchema = z.enum(["trial", "start", "pro"]);
type ClinicPlan = z.infer<typeof clinicPlanSchema>;

export const FEATURE_DISABLED_MESSAGE = "Bu funksiya ushbu kabinet uchun o‘chirilgan.";

export const featureKeySchema = z.enum([
  "ai_telegram",
  "ai_instagram",
  "instagram_channel",
  "telegram_channel",
  "doctor_bot",
  "doctor_voice_commands",
  "mini_app",
  "daily_digests",
  "checkout_payments",
  "reports",
  "recall",
  "smart_calendar",
  "ai_style_learning",
  "patient_import",
  "login_google",
  "login_telegram",
]);
export type FeatureKey = z.infer<typeof featureKeySchema>;

export interface FeatureDefinition {
  key: FeatureKey;
  label: string;
  description: string;
  defaults: Record<ClinicPlan, boolean>;
}

export const FEATURES: readonly FeatureDefinition[] = [
  {
    key: "ai_telegram",
    label: "Telegram AI javoblari",
    description: "AI administrator Telegram Business xabarlariga javob beradi.",
    defaults: { trial: true, start: true, pro: true },
  },
  {
    key: "ai_instagram",
    label: "Instagram AI javoblari",
    description: "AI administrator Instagram Direct xabarlariga javob beradi.",
    defaults: { trial: false, start: false, pro: true },
  },
  {
    key: "instagram_channel",
    label: "Instagram ulanishi",
    description: "Kabinet Instagram professional akkauntini ulashi mumkin.",
    defaults: { trial: false, start: true, pro: true },
  },
  {
    key: "telegram_channel",
    label: "Telegram Business ulanishi",
    description: "Kabinet Telegram Business kanalini ulashi mumkin.",
    defaults: { trial: true, start: true, pro: true },
  },
  {
    key: "doctor_bot",
    label: "Shifokor boti bildirishnomalari",
    description: "Yangi qabul, uzatish va favqulodda holatlar shifokor botiga yuboriladi.",
    defaults: { trial: true, start: true, pro: true },
  },
  {
    key: "doctor_voice_commands",
    label: "Shifokor boti buyruqlari",
    description: "Shifokor @shifoaidoktorbot orqali ovozli va matnli buyruq beradi.",
    defaults: { trial: false, start: true, pro: true },
  },
  {
    key: "mini_app",
    label: "Telegram Mini App",
    description: "Shifokor Telegram Mini App orqali kabinetga kiradi.",
    defaults: { trial: true, start: true, pro: true },
  },
  {
    key: "daily_digests",
    label: "Kunlik dayjestlar",
    description: "Ertalab 08:30 va kechqurun 20:30 dayjestlari yuboriladi.",
    defaults: { trial: true, start: true, pro: true },
  },
  {
    key: "checkout_payments",
    label: "To‘lov, qarz va klinik izoh",
    description: "Qabul yakunida to‘lov, qarz va klinik izoh yoziladi.",
    defaults: { trial: true, start: true, pro: true },
  },
  {
    key: "reports",
    label: "Hisobotlar",
    description: "Hisobotlar sahifasi va kunlik tushum.",
    defaults: { trial: true, start: true, pro: true },
  },
  {
    key: "recall",
    label: "Recall eslatmalari",
    description: "Qayta chaqirish eslatmalari va navbat.",
    defaults: { trial: false, start: true, pro: true },
  },
  {
    key: "smart_calendar",
    label: "Smart Calendar",
    description: "Bo‘sh slot takliflari va kutish ro‘yxati.",
    defaults: { trial: false, start: true, pro: true },
  },
  {
    key: "ai_style_learning",
    label: "AI uslubi",
    description: "Shifokor yozish uslubini o‘rganish va qo‘llash.",
    defaults: { trial: false, start: false, pro: true },
  },
  {
    key: "patient_import",
    label: "Bemor importi",
    description: "Daftar yoki fayldan bemor qoralamalarini import qilish.",
    defaults: { trial: false, start: true, pro: true },
  },
  {
    key: "login_google",
    label: "Google orqali kirish",
    description: "Shifokor Google akkaunti bilan veb-panelga kiradi.",
    defaults: { trial: true, start: true, pro: true },
  },
  {
    key: "login_telegram",
    label: "Telegram orqali kirish",
    description: "Shifokor Telegram Login Widget yoki bot orqali veb-panelga kiradi.",
    defaults: { trial: true, start: true, pro: true },
  },
] as const;

export const FEATURE_BY_KEY: Record<FeatureKey, FeatureDefinition> = Object.fromEntries(
  FEATURES.map((feature) => [feature.key, feature]),
) as Record<FeatureKey, FeatureDefinition>;

export function featureTariffDefault(key: FeatureKey, plan: ClinicPlan): boolean {
  return FEATURE_BY_KEY[key].defaults[plan];
}

export function resolveFeatureEnabled(
  key: FeatureKey,
  plan: ClinicPlan,
  override: boolean | undefined,
): boolean {
  return override ?? featureTariffDefault(key, plan);
}

export const clinicPlanForFeaturesSchema = clinicPlanSchema;

export const clinicFeatureStateSchema = z.strictObject({
  key: featureKeySchema,
  label: z.string().min(1),
  description: z.string().min(1),
  enabled: z.boolean(),
  source: z.enum(["tariff", "override"]),
  tariffDefault: z.boolean(),
});
export type ClinicFeatureState = z.infer<typeof clinicFeatureStateSchema>;

export const clinicFeaturesResponseSchema = z.strictObject({
  plan: clinicPlanSchema,
  features: clinicFeatureStateSchema.array(),
});
export type ClinicFeaturesResponse = z.infer<typeof clinicFeaturesResponseSchema>;

export const adminFeatureUpdateSchema = z.strictObject({
  key: featureKeySchema,
  enabled: z.boolean(),
});
export type AdminFeatureUpdate = z.infer<typeof adminFeatureUpdateSchema>;

export const adminFeatureResetSchema = z.strictObject({
  key: featureKeySchema,
});
export type AdminFeatureReset = z.infer<typeof adminFeatureResetSchema>;
