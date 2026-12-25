import { z } from "zod";

export const reportsPeriodSchema = z.enum(["today", "week", "month"]);
export type ReportsPeriod = z.infer<typeof reportsPeriodSchema>;

const ymdSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const reportsSummaryQuerySchema = z.strictObject({
  period: reportsPeriodSchema.optional().default("today"),
  from: ymdSchema.optional(),
  to: ymdSchema.optional(),
});
export type ReportsSummaryQuery = z.infer<typeof reportsSummaryQuerySchema>;

export const reportsDailyPointSchema = z.strictObject({
  date: ymdSchema,
  paidUzs: z.number().int().min(0),
  debtUzs: z.number().int().min(0),
  appointments: z.number().int().min(0),
  completed: z.number().int().min(0),
});
export type ReportsDailyPoint = z.infer<typeof reportsDailyPointSchema>;

export const reportsServiceBreakdownSchema = z.strictObject({
  serviceId: z.string().min(1).nullable(),
  serviceName: z.string().min(1),
  completedCount: z.number().int().min(0),
  paidUzs: z.number().int().min(0),
});
export type ReportsServiceBreakdown = z.infer<typeof reportsServiceBreakdownSchema>;

export const reportsDebtorSchema = z.strictObject({
  patientId: z.string().min(1),
  patientName: z.string().min(1),
  phoneE164: z.string().nullable(),
  appointmentId: z.string().min(1),
  startAt: z.string().min(1),
  serviceName: z.string().nullable(),
  debtAmountUzs: z.number().int().min(0),
  paidAmountUzs: z.number().int().min(0),
});
export type ReportsDebtor = z.infer<typeof reportsDebtorSchema>;

export const reportsSummarySchema = z.strictObject({
  period: reportsPeriodSchema,
  from: ymdSchema,
  to: ymdSchema,
  timezone: z.literal("Asia/Tashkent"),
  totalPaidUzs: z.number().int().min(0),
  totalDebtUzs: z.number().int().min(0),
  totalBilledUzs: z.number().int().min(0),
  averageCheckUzs: z.number().int().min(0),
  completionRate: z.number().min(0).max(1),
  counts: z.strictObject({
    total: z.number().int().min(0),
    completed: z.number().int().min(0),
    confirmed: z.number().int().min(0),
    pending: z.number().int().min(0),
    cancelled: z.number().int().min(0),
    noShow: z.number().int().min(0),
    aiBooked: z.number().int().min(0),
    manual: z.number().int().min(0),
  }),
  daily: z.array(reportsDailyPointSchema),
  topServices: z.array(reportsServiceBreakdownSchema),
  debtors: z.array(reportsDebtorSchema),
});
export type ReportsSummary = z.infer<typeof reportsSummarySchema>;
