import { z } from "zod";

export const conversationChannelSchema = z.enum([
  "telegram_business",
  "instagram",
  "whatsapp",
]);
export type ConversationChannel = z.infer<typeof conversationChannelSchema>;

export const conversationStatusSchema = z.enum(["ai_active", "handed_off", "closed"]);
export type ConversationStatus = z.infer<typeof conversationStatusSchema>;

export const conversationSchema = z.strictObject({
  id: z.string().min(1),
  clinicId: z.string().min(1),
  patientId: z.string().min(1).nullable(),
  channel: conversationChannelSchema,
  status: conversationStatusSchema,
  lastMessageAt: z.string().min(1).nullable(),
});
export type Conversation = z.infer<typeof conversationSchema>;
