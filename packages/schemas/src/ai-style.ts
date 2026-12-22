import { z } from "zod";

export const styleFormalitySchema = z.enum(["siz", "sen", "mixed"]);
export const styleLengthSchema = z.enum(["short", "medium", "long"]);
export const styleEmojiUsageSchema = z.enum(["none", "rare", "frequent"]);
export const styleLanguageMixSchema = z.enum(["uz", "ru", "mixed"]);

export const styleProfileSchema = z.strictObject({
  greetingHabits: z.string().min(1).max(400),
  formality: styleFormalitySchema,
  averageMessageLength: styleLengthSchema,
  emojiUsage: styleEmojiUsageSchema,
  languageMix: styleLanguageMixSchema,
  signaturePhrases: z.array(z.string().min(1).max(80)).max(8),
  closingStyle: z.string().min(1).max(240),
  toneSummary: z.string().min(1).max(600),
  examples: z.array(z.string().min(1).max(220)).max(5),
});
export type StyleProfileDto = z.infer<typeof styleProfileSchema>;

export const aiStyleSettingsSchema = z.strictObject({
  enabled: z.boolean(),
  profile: styleProfileSchema.nullable(),
  customNotes: z.string().nullable(),
  sampleCount: z.number().int().min(0),
  updatedAt: z.string().nullable(),
  liveRepliesAvailable: z.boolean(),
  liveReplyCount: z.number().int().min(0),
});
export type AiStyleSettings = z.infer<typeof aiStyleSettingsSchema>;

export const aiStyleAnalyzeTextSchema = z.strictObject({
  text: z.string().min(8).max(20_000),
});
export type AiStyleAnalyzeText = z.infer<typeof aiStyleAnalyzeTextSchema>;

export const aiStyleImportTelegramSchema = z.strictObject({
  exportJson: z.union([z.string().min(2), z.record(z.string(), z.unknown())]),
  senderName: z.string().min(1).max(120).optional(),
});
export type AiStyleImportTelegram = z.infer<typeof aiStyleImportTelegramSchema>;

export const aiStylePatchSchema = z
  .strictObject({
    enabled: z.boolean().optional(),
    customNotes: z.string().max(2000).nullable().optional(),
    toneSummary: z.string().min(1).max(600).optional(),
    reset: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.reset === true ||
      value.enabled !== undefined ||
      value.customNotes !== undefined ||
      value.toneSummary !== undefined,
    { message: "enabled, customNotes, toneSummary yoki reset kerak." },
  );
export type AiStylePatch = z.infer<typeof aiStylePatchSchema>;
