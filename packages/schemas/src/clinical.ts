import { z } from "zod";

export const auditActorTypeSchema = z.enum([
  "doctor",
  "ai",
  "system",
  "support",
  "cli_admin",
  "super_admin",
]);
export type AuditActorType = z.infer<typeof auditActorTypeSchema>;

/** Prisma-backed appointment statuses (legacy DB enum). Prefer appointmentUiStatusSchema for UI/PR-2. */
export const appointmentStatusSchema = z.enum([
  "scheduled",
  "confirmed",
  "completed",
  "cancelled",
  "no_show",
]);
export type AppointmentStatus = z.infer<typeof appointmentStatusSchema>;

export {
  appointmentCreateSchema,
  appointmentListQuerySchema,
  appointmentListResponseSchema,
  appointmentSchema,
  appointmentSourceSchema,
  appointmentCheckoutSchema,
  appointmentSettleDebtSchema,
  appointmentStatusUpdateSchema,
  appointmentUiStatusSchema,
  appointmentUpdateSchema,
  availableSlotsQuerySchema,
  availableSlotsResponseSchema,
  dbStatusToUi,
  slotConflictErrorSchema,
  todayDashboardResponseSchema,
  uiStatusToDb,
  UI_STATUS_LABEL,
} from "./appointments.js";
export type {
  Appointment,
  AppointmentCreate,
  AppointmentListQuery,
  AppointmentListResponse,
  AppointmentRecord,
  AppointmentSource,
  AppointmentCheckout,
  AppointmentSettleDebt,
  AppointmentStatusUpdate,
  AppointmentUiStatus,
  AppointmentUpdate,
  AvailableSlotsQuery,
  AvailableSlotsResponse,
  CreateAppointment,
  RescheduleAppointment,
  SlotConflictError,
  TodayDashboardResponse,
  TodayHandoffChat,
  UpdateAppointmentStatus,
} from "./appointments.js";

export {
  CONVERSATION_STATUS_LABEL,
  conversationChannelSchema,
  conversationDetailSchema,
  conversationListFilterSchema,
  conversationListQuerySchema,
  conversationListResponseSchema,
  conversationSchema,
  conversationStatusSchema,
  messageDeliveryStatusSchema,
  messageDirectionSchema,
  messageItemSchema,
  messageSenderTypeSchema,
  sendDoctorReplySchema,
  simulateInboundMessageSchema,
  toggleHandoffSchema,
} from "./conversations.js";
export type {
  Conversation,
  ConversationChannel,
  ConversationDetail,
  ConversationListFilter,
  ConversationListItem,
  ConversationListQuery,
  ConversationListResponse,
  ConversationStatus,
  MessageDeliveryStatus,
  MessageDirection,
  MessageItem,
  MessageSenderType,
  SendDoctorReply,
  SimulateInboundMessage,
  ToggleHandoff,
} from "./conversations.js";

export {
  duplicatePhoneErrorSchema,
  patientCreateSchema,
  patientDetailSchema,
  patientFamilyRelationSchema,
  patientGenderSchema,
  patientListFilterSchema,
  patientListQuerySchema,
  patientListResponseSchema,
  patientMergeSchema,
  patientNoteCreateSchema,
  patientNoteSchema,
  patientSchema,
  patientUpdateSchema,
  storedPhoneSchema,
  uzPhoneE164Schema,
} from "./patients.js";
export type {
  DuplicatePhoneError,
  Patient,
  PatientCreate,
  PatientDetail,
  PatientFamilyRelation,
  PatientGender,
  PatientListFilter,
  PatientListQuery,
  PatientListResponse,
  PatientMerge,
  PatientNote,
  PatientNoteCreate,
  PatientRecord,
  PatientUpdate,
} from "./patients.js";

export const patientDraftSchema = z.strictObject({
  id: z.string().min(1),
  clinicId: z.string().min(1),
  branchId: z.string().min(1).nullable(),
  patientId: z.string().min(1).nullable(),
  source: z.string().min(1),
});
export type PatientDraftRecord = z.infer<typeof patientDraftSchema>;

export const healthResponseSchema = z.strictObject({
  status: z.literal("ok"),
  service: z.enum(["api", "worker"]),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const healthLiveResponseSchema = z.strictObject({
  status: z.literal("ok"),
});
export type HealthLiveResponse = z.infer<typeof healthLiveResponseSchema>;

export const healthReadyResponseSchema = z.strictObject({
  status: z.enum(["ok", "degraded"]),
  checks: z.strictObject({
    database: z.boolean(),
    redis: z.boolean(),
    telegramConfigured: z.boolean().optional(),
    geminiConfigured: z.boolean().optional(),
  }),
});
export type HealthReadyResponse = z.infer<typeof healthReadyResponseSchema>;

export {
  aiUsageSummarySchema,
  notificationDeliverySchema,
  notificationEventTypeSchema,
  notificationSettingsSchema,
  notificationSettingsUpdateSchema,
  notificationTestResponseSchema,
} from "./notifications.js";
export type {
  AiUsageSummary,
  NotificationDelivery,
  NotificationEventType,
  NotificationSettings,
  NotificationSettingsUpdate,
  NotificationTestResponse,
} from "./notifications.js";

export const webhookAckSchema = z.strictObject({
  accepted: z.literal(true),
});
export type WebhookAck = z.infer<typeof webhookAckSchema>;
