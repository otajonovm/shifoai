import { z } from "zod";

export const recallTaskStatusSchema = z.enum([
  "pending","awaiting_approval","approved","sent","responded","booked",
  "completed","skipped","failed","opted_out",
]);
export type RecallTaskStatus = z.infer<typeof recallTaskStatusSchema>;

export const recallPreviewSchema = z.strictObject({ message: z.string().min(1).max(1000) });
export type RecallPreview = z.infer<typeof recallPreviewSchema>;
export const recallGenerateSchema = z.strictObject({ created: z.number().int().nonnegative() });
export type RecallGenerate = z.infer<typeof recallGenerateSchema>;
export const recallDeliverySchema = z.strictObject({
  status: z.enum(["sent","failed","skipped"]),
  message: z.string().min(1).max(1000),
});
export type RecallDelivery = z.infer<typeof recallDeliverySchema>;

export const recallTaskSchema = z.strictObject({
  id: z.string(),
  patientId: z.string(),
  patientName: z.string().nullable(),
  appointmentId: z.string().nullable(),
  reason: z.string(),
  scheduledAt: z.string(),
  status: recallTaskStatusSchema,
  attemptCount: z.number().int().nonnegative(),
  lastContactedAt: z.string().nullable(),
  response: z.string().nullable(),
  bookedAppointmentId: z.string().nullable(),
  messagePreview: z.string().nullable(),
  createdAt: z.string(),
});
export type RecallTask = z.infer<typeof recallTaskSchema>;

export const recallTaskCreateSchema = z.strictObject({
  patientId: z.string().min(1),
  appointmentId: z.string().min(1).optional(),
  visitId: z.string().min(1).optional(),
  reason: z.enum([
    "unfinished_treatment","overdue_control","cancelled_reschedule",
    "no_show","long_absence","planned_service",
  ]),
  scheduledAt: z.string().datetime().optional(),
  dedupeKey: z.string().min(1).max(160).optional(),
});
export type RecallTaskCreate = z.infer<typeof recallTaskCreateSchema>;

export const recallRuleSchema = z.strictObject({
  id: z.string(),
  reason: z.string(),
  enabled: z.boolean(),
  delayDays: z.number().int().nonnegative(),
  minIntervalDays: z.number().int().min(1),
  maxAttempts: z.number().int().min(1).max(20),
  approvalMode: z.enum(["manual","automatic"]),
  messageStyle: z.enum(["professional","warm","concise"]),
  allowedChannels: z.array(z.enum(["telegram","instagram"])),
  allowedTimeFrom: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  allowedTimeTo: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});
export type RecallRule = z.infer<typeof recallRuleSchema>;

export const recallRuleUpdateSchema = z.strictObject({
  enabled: z.boolean().optional(),
  delayDays: z.number().int().nonnegative().optional(),
  minIntervalDays: z.number().int().min(1).optional(),
  maxAttempts: z.number().int().min(1).max(20).optional(),
  approvalMode: z.enum(["manual","automatic"]).optional(),
  messageStyle: z.enum(["professional","warm","concise"]).optional(),
  allowedChannels: z.array(z.enum(["telegram","instagram"])).optional(),
  allowedTimeFrom: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  allowedTimeTo: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
});
export type RecallRuleUpdate = z.infer<typeof recallRuleUpdateSchema>;

export const recallTaskActionSchema = z.strictObject({
  status: z.enum(["approved","skipped","responded","sent","failed","opted_out","booked","completed"]).optional(),
  response: z.string().trim().min(1).max(1000).optional(),
  messagePreview: z.string().trim().min(1).max(1000).optional(),
  bookedAppointmentId: z.string().min(1).optional(),
});
export type RecallTaskAction = z.infer<typeof recallTaskActionSchema>;

export const recallPreferencesSchema = z.strictObject({
  allowedChannels: z.array(z.enum(["telegram","instagram"])),
  consentRecall: z.boolean(),
  consentSmartFill: z.boolean(),
});
export type RecallPreferences = z.infer<typeof recallPreferencesSchema>;

export const recallPreferenceRowSchema = recallPreferencesSchema.extend({
  patientId: z.string().min(1),
  patientName: z.string().min(1),
});
export type RecallPreferenceRow = z.infer<typeof recallPreferenceRowSchema>;
export const recallPreferenceListSchema = z.strictObject({
  items: z.array(recallPreferenceRowSchema),
});
export type RecallPreferenceList = z.infer<typeof recallPreferenceListSchema>;

export const recallStatsSchema = z.strictObject({
  callablePatients: z.number().int().nonnegative(),
  dueToday: z.number().int().nonnegative(),
  sent: z.number().int().nonnegative(),
  booked: z.number().int().nonnegative(),
  returnedPatients: z.number().int().nonnegative(),
  realizedRevenueUzs: z.number().int().nonnegative(),
  pendingRevenueUzs: z.number().int().nonnegative(),
});
export type RecallStats = z.infer<typeof recallStatsSchema>;

export const waitlistStatusSchema = z.enum([
  "waiting","eligible","offered","booked","expired","paused","cancelled",
]);
export type WaitlistStatus = z.infer<typeof waitlistStatusSchema>;

export const waitlistStatusUpdateSchema = z.strictObject({
  status: z.enum(["waiting", "eligible", "paused", "cancelled"]),
});
export type WaitlistStatusUpdate = z.infer<typeof waitlistStatusUpdateSchema>;

export const waitlistCreateSchema = z.strictObject({
  patientId: z.string().min(1),
  serviceId: z.string().min(1).optional(),
  preferredDoctorId: z.string().min(1).optional(),
  allowedDoctorIds: z.array(z.string().min(1)).max(20).default([]),
  durationMinutes: z.number().int().min(5).max(480),
  preferredDays: z.array(z.number().int().min(1).max(7)).max(7).default([]),
  preferredTimeFrom: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  preferredTimeTo: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  availableFrom: z.string().datetime(),
  availableUntil: z.string().datetime(),
  priority: z.number().int().min(0).max(100).default(0),
  reason: z.string().trim().max(500).optional(),
  channel: z.enum(["telegram","instagram"]).default("telegram"),
});
export type WaitlistCreate = z.infer<typeof waitlistCreateSchema>;

export const waitlistEntrySchema = z.strictObject({
  id: z.string(),
  patientId: z.string(),
  patientName: z.string().nullable(),
  serviceId: z.string().nullable(),
  preferredDoctorId: z.string().nullable(),
  allowedDoctorIds: z.array(z.string()),
  durationMinutes: z.number().int(),
  preferredDays: z.array(z.number().int()),
  preferredTimeFrom: z.string(),
  preferredTimeTo: z.string(),
  availableFrom: z.string(),
  availableUntil: z.string(),
  priority: z.number().int(),
  status: waitlistStatusSchema,
  channel: z.string(),
  createdAt: z.string(),
});
export type WaitlistEntry = z.infer<typeof waitlistEntrySchema>;

export const slotOfferCreateSchema = z.strictObject({
  waitlistEntryId: z.string().min(1),
  slotStart: z.string().datetime(),
  slotEnd: z.string().datetime(),
  expiresInMinutes: z.number().int().min(5).max(1440).default(60),
  channel: z.enum(["telegram","instagram"]).optional(),
});
export type SlotOfferCreate = z.infer<typeof slotOfferCreateSchema>;

export const slotOfferSchema = z.strictObject({
  id: z.string(),
  patientId: z.string(),
  patientName: z.string().nullable(),
  waitlistEntryId: z.string(),
  slotStart: z.string(),
  slotEnd: z.string(),
  channel: z.string(),
  status: z.enum(["offered","accepted","declined","expired","cancelled","superseded"]),
  expiresAt: z.string(),
  respondedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type SlotOffer = z.infer<typeof slotOfferSchema>;

export const slotOfferAcceptSchema = z.strictObject({
  token: z.string().min(32).max(256),
});
export type SlotOfferAccept = z.infer<typeof slotOfferAcceptSchema>;
export const publicSlotOfferAcceptSchema = z.strictObject({
  clinicId: z.string().min(1),
  token: z.string().min(32).max(256),
});
export type PublicSlotOfferAccept = z.infer<typeof publicSlotOfferAcceptSchema>;
export const publicSlotOfferDeclineSchema = publicSlotOfferAcceptSchema;
export type PublicSlotOfferDecline = z.infer<typeof publicSlotOfferDeclineSchema>;

export const smartCalendarStatsSchema = z.strictObject({
  availableSlots: z.number().int().nonnegative(),
  filledSlots: z.number().int().nonnegative(),
  unfilledSlots: z.number().int().nonnegative(),
  offersSent: z.number().int().nonnegative(),
  acceptedPercent: z.number().nonnegative(),
  declinedPercent: z.number().nonnegative(),
  averageAcceptanceMinutes: z.number().nonnegative(),
  realizedRevenueUzs: z.number().int().nonnegative(),
});
export type SmartCalendarStats = z.infer<typeof smartCalendarStatsSchema>;
export const recallTaskListSchema = z.strictObject({ items: z.array(recallTaskSchema) });
export type RecallTaskList = z.infer<typeof recallTaskListSchema>;
export const recallRuleListSchema = z.strictObject({ items: z.array(recallRuleSchema) });
export type RecallRuleList = z.infer<typeof recallRuleListSchema>;
export const waitlistEntryListSchema = z.strictObject({ items: z.array(waitlistEntrySchema) });
export type WaitlistEntryList = z.infer<typeof waitlistEntryListSchema>;
export const slotOfferListSchema = z.strictObject({ items: z.array(slotOfferSchema) });
export type SlotOfferList = z.infer<typeof slotOfferListSchema>;
