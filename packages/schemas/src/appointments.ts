import { z } from "zod";

/** UI / PR-2 appointment statuses (Uzbek Latin keys). */
export const appointmentUiStatusSchema = z.enum([
  "yangi",
  "tasdiqlangan",
  "kutilmoqda",
  "keldi",
  "kelmadi",
  "bekor",
]);
export type AppointmentUiStatus = z.infer<typeof appointmentUiStatusSchema>;

/** Prisma-backed appointment statuses. */
export const appointmentDbStatusSchema = z.enum([
  "scheduled",
  "confirmed",
  "completed",
  "cancelled",
  "no_show",
]);
export type AppointmentDbStatus = z.infer<typeof appointmentDbStatusSchema>;

export const appointmentSourceSchema = z.enum([
  "manual",
  "telegram_business",
  "instagram",
  "whatsapp",
  "import",
  "smart_calendar",
]);
export type AppointmentSource = z.infer<typeof appointmentSourceSchema>;

export const appointmentSchema = z.strictObject({
  id: z.string().min(1),
  clinicId: z.string().min(1),
  patientId: z.string().min(1),
  patientName: z.string().min(1).optional(),
  serviceId: z.string().min(1).nullable(),
  serviceName: z.string().min(1).nullable().optional(),
  serviceDurationMinutes: z.number().int().min(0).nullable().optional(),
  startAt: z.string().min(1),
  endAt: z.string().min(1).nullable(),
  bufferMinutes: z.number().int().min(0).default(0),
  status: appointmentUiStatusSchema,
  source: appointmentSourceSchema,
  notes: z.string().nullable(),
  cancelledReason: z.string().nullable().optional(),
  createdBy: z.string().min(1).nullable().optional(),
  paidAmountUzs: z.number().int().min(0).default(0),
  debtAmountUzs: z.number().int().min(0).default(0),
  clinicalNote: z.string().nullable().default(null),
  createdAt: z.string().min(1).optional(),
  updatedAt: z.string().min(1).optional(),
});
export type Appointment = z.infer<typeof appointmentSchema>;

/** Legacy alias. */
export type AppointmentRecord = Appointment;

export const appointmentCreateSchema = z.strictObject({
  patientId: z.string().min(1),
  serviceId: z.string().min(1),
  startAt: z.string().min(1),
  notes: z.string().max(4000).nullable().optional(),
  source: appointmentSourceSchema.optional().default("manual"),
  /** Doctor/panel only. AI bookings never set this. */
  allowPast: z.boolean().optional(),
});
export type AppointmentCreate = z.infer<typeof appointmentCreateSchema>;
/** Alias requested in PR-2. */
export type CreateAppointment = AppointmentCreate;

export const appointmentUpdateSchema = z.strictObject({
  patientId: z.string().min(1).optional(),
  serviceId: z.string().min(1).optional(),
  startAt: z.string().min(1).optional(),
  notes: z.string().max(4000).nullable().optional(),
});
export type AppointmentUpdate = z.infer<typeof appointmentUpdateSchema>;
export type RescheduleAppointment = AppointmentUpdate;

export const appointmentStatusUpdateSchema = z.strictObject({
  status: z.enum(["yangi", "tasdiqlangan", "keldi", "kelmadi", "bekor"]),
  cancelledReason: z.string().max(500).nullable().optional(),
});
export type AppointmentStatusUpdate = z.infer<typeof appointmentStatusUpdateSchema>;
export type UpdateAppointmentStatus = AppointmentStatusUpdate;

const uzsAmountSchema = z.number().int().min(0).max(1_000_000_000);

export const appointmentCheckoutSchema = z.strictObject({
  paidAmountUzs: uzsAmountSchema,
  debtAmountUzs: uzsAmountSchema,
  clinicalNote: z.string().max(4000).nullable().optional(),
  complete: z.boolean().optional().default(true),
});
export type AppointmentCheckout = z.infer<typeof appointmentCheckoutSchema>;

export const appointmentSettleDebtSchema = z.strictObject({
  amountUzs: uzsAmountSchema.optional(),
});
export type AppointmentSettleDebt = z.infer<typeof appointmentSettleDebtSchema>;

export const appointmentListQuerySchema = z.strictObject({
  from: z.string().min(1).optional(),
  to: z.string().min(1).optional(),
  patientId: z.string().min(1).optional(),
  status: appointmentUiStatusSchema.optional(),
});
export type AppointmentListQuery = z.infer<typeof appointmentListQuerySchema>;

export const appointmentListResponseSchema = z.strictObject({
  items: z.array(appointmentSchema),
});
export type AppointmentListResponse = z.infer<typeof appointmentListResponseSchema>;

export const availableSlotsQuerySchema = z.strictObject({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  serviceId: z.string().min(1),
});
export type AvailableSlotsQuery = z.infer<typeof availableSlotsQuerySchema>;

export const availableSlotsResponseSchema = z.strictObject({
  date: z.string(),
  serviceId: z.string(),
  durationMinutes: z.number().int().min(1),
  bufferMinutes: z.number().int().min(0),
  slots: z.array(
    z.strictObject({
      startAt: z.string().min(1),
      endAt: z.string().min(1),
    }),
  ),
});
export type AvailableSlotsResponse = z.infer<typeof availableSlotsResponseSchema>;

export const slotConflictErrorSchema = z.strictObject({
  code: z.literal("SLOT_CONFLICT"),
  message: z.string().min(1),
});
export type SlotConflictError = z.infer<typeof slotConflictErrorSchema>;

export const todayHandoffChatSchema = z.strictObject({
  id: z.string().min(1),
  patientName: z.string().nullable(),
  preview: z.string().nullable(),
  handoffReason: z.string().nullable(),
  lastMessageAt: z.string().nullable(),
  unreadCount: z.number().int().min(0),
  emergencyFlagged: z.boolean(),
});
export type TodayHandoffChat = z.infer<typeof todayHandoffChatSchema>;

export const todayDashboardResponseSchema = z.strictObject({
  date: z.string(),
  timezone: z.literal("Asia/Tashkent"),
  kpis: z.strictObject({
    totalToday: z.number().int().min(0),
    freeSlots: z.number().int().min(0),
    completed: z.number().int().min(0),
    waiting: z.number().int().min(0),
    noShow: z.number().int().min(0),
    cancelled: z.number().int().min(0),
  }),
  appointments: z.array(appointmentSchema),
  handedOffConversations: z.array(todayHandoffChatSchema).default([]),
});
export type TodayDashboardResponse = z.infer<typeof todayDashboardResponseSchema>;

export function dbStatusToUi(
  status: AppointmentDbStatus,
  startAt?: Date | string | null,
  now = new Date(),
): AppointmentUiStatus {
  if (status === "scheduled") return "yangi";
  if (status === "completed") return "keldi";
  if (status === "no_show") return "kelmadi";
  if (status === "cancelled") return "bekor";
  if (status === "confirmed") {
    if (startAt) {
      const start = typeof startAt === "string" ? new Date(startAt) : startAt;
      if (!Number.isNaN(start.getTime()) && start.getTime() <= now.getTime()) {
        return "kutilmoqda";
      }
    }
    return "tasdiqlangan";
  }
  return "yangi";
}

export function uiStatusToDb(
  status: Exclude<AppointmentUiStatus, "kutilmoqda"> | "kutilmoqda",
): AppointmentDbStatus {
  switch (status) {
    case "yangi":
      return "scheduled";
    case "tasdiqlangan":
    case "kutilmoqda":
      return "confirmed";
    case "keldi":
      return "completed";
    case "kelmadi":
      return "no_show";
    case "bekor":
      return "cancelled";
    default:
      return "scheduled";
  }
}

export const UI_STATUS_LABEL: Record<AppointmentUiStatus, string> = {
  yangi: "Yangi",
  tasdiqlangan: "Tasdiqlangan",
  kutilmoqda: "Kutilmoqda",
  keldi: "Keldi",
  kelmadi: "Kelmadi",
  bekor: "Bekor",
};
