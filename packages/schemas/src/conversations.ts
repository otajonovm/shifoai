import { z } from "zod";

export const conversationChannelSchema = z.enum([
  "telegram_business",
  "demo",
  "instagram",
  "whatsapp",
]);
export type ConversationChannel = z.infer<typeof conversationChannelSchema>;

export const conversationStatusSchema = z.enum(["ai_active", "handed_off", "resolved"]);
export type ConversationStatus = z.infer<typeof conversationStatusSchema>;

export const messageDirectionSchema = z.enum(["inbound", "outbound"]);
export type MessageDirection = z.infer<typeof messageDirectionSchema>;

export const messageSenderTypeSchema = z.enum(["patient", "ai", "doctor", "system"]);
export type MessageSenderType = z.infer<typeof messageSenderTypeSchema>;

export const messageDeliveryStatusSchema = z.enum(["pending", "sent", "failed"]);
export type MessageDeliveryStatus = z.infer<typeof messageDeliveryStatusSchema>;

export const conversationListFilterSchema = z.enum([
  "ALL",
  "AI_ACTIVE",
  "HANDED_OFF",
  "RESOLVED",
]);
export type ConversationListFilter = z.infer<typeof conversationListFilterSchema>;

export const conversationSchema = z.strictObject({
  id: z.string().min(1),
  clinicId: z.string().min(1),
  patientId: z.string().min(1).nullable(),
  patientName: z.string().nullable().optional(),
  channel: conversationChannelSchema,
  externalChatId: z.string().nullable().optional(),
  externalUserName: z.string().nullable().optional(),
  status: conversationStatusSchema,
  handoffReason: z.string().nullable().optional(),
  handoffAt: z.string().nullable().optional(),
  lastPatientMessageAt: z.string().nullable().optional(),
  lastMessageAt: z.string().min(1).nullable(),
  unreadCount: z.number().int().min(0).optional(),
  preview: z.string().nullable().optional(),
  within24hWindow: z.boolean().optional(),
  emergencyFlagged: z.boolean().optional(),
});
export type Conversation = z.infer<typeof conversationSchema>;
export type ConversationListItem = Conversation;

export const messageItemSchema = z.strictObject({
  id: z.string().min(1),
  conversationId: z.string().min(1),
  direction: messageDirectionSchema,
  senderType: messageSenderTypeSchema,
  body: z.string().nullable(),
  externalMessageId: z.string().nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  deliveryStatus: messageDeliveryStatusSchema.optional().default("sent"),
  createdAt: z.string().min(1),
});
export type MessageItem = z.infer<typeof messageItemSchema>;

export const conversationListQuerySchema = z.strictObject({
  status: conversationListFilterSchema.default("ALL"),
  q: z.string().default(""),
});
export type ConversationListQuery = z.infer<typeof conversationListQuerySchema>;

export const conversationListResponseSchema = z.strictObject({
  items: z.array(conversationSchema),
});
export type ConversationListResponse = z.infer<typeof conversationListResponseSchema>;

export const conversationDetailSchema = conversationSchema.extend({
  messages: z.array(messageItemSchema),
  linkedPatient: z
    .strictObject({
      id: z.string().min(1),
      fullName: z.string().min(1),
      phoneE164: z.string().nullable(),
    })
    .nullable(),
  upcomingAppointments: z.array(
    z.strictObject({
      id: z.string().min(1),
      startAt: z.string().min(1),
      serviceName: z.string().nullable(),
      status: z.string().min(1),
    }),
  ),
});
export type ConversationDetail = z.infer<typeof conversationDetailSchema>;

export const sendDoctorReplySchema = z.strictObject({
  body: z.string().trim().min(1).max(4000),
});
export type SendDoctorReply = z.infer<typeof sendDoctorReplySchema>;

export const toggleHandoffSchema = z.strictObject({
  mode: z.enum(["HANDED_OFF", "AI_ACTIVE"]),
  reason: z.string().trim().max(500).optional(),
});
export type ToggleHandoff = z.infer<typeof toggleHandoffSchema>;

export const simulateInboundMessageSchema = z.strictObject({
  text: z.string().trim().min(1).max(4000),
  conversationId: z.string().min(1).optional(),
  language: z.enum(["uz", "ru"]).default("uz"),
  patientName: z.string().trim().min(1).max(120).optional(),
});
export type SimulateInboundMessage = z.infer<typeof simulateInboundMessageSchema>;

export const CONVERSATION_STATUS_LABEL: Record<ConversationStatus, string> = {
  ai_active: "AI faol",
  handed_off: "Sizni kutmoqda",
  resolved: "Yopilgan",
};
