import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { createTelegramBusinessAdapterFromEnv } from "@shifoai/channels";
import { withClinic, type PrismaClient } from "@shifoai/db";
import type {
  RecallPreferences,
  RecallRule,
  RecallRuleUpdate,
  RecallTask,
  RecallTaskAction,
  RecallTaskCreate,
} from "@shifoai/schemas";
import { PRISMA } from "../../common/prisma.module.js";
import { tashkentYmd } from "../appointments/slots.js";

const REASONS = [
  "unfinished_treatment","overdue_control","cancelled_reschedule",
  "no_show","long_absence","planned_service",
] as const;

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

@Injectable()
export class RecallService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async listTasks(clinicId: string): Promise<RecallTask[]> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const rows = await tx.recallTask.findMany({
        where: { clinicId },
        include: { patient: { select: { fullName: true } } },
        orderBy: [{ scheduledAt: "asc" }, { createdAt: "desc" }],
      });
      return rows.map((row) => ({
        id: row.id,
        patientId: row.patientId,
        patientName: row.patient.fullName,
        appointmentId: row.appointmentId,
        reason: row.reason,
        scheduledAt: row.scheduledAt.toISOString(),
        status: row.status,
        attemptCount: row.attemptCount,
        lastContactedAt: iso(row.lastContactedAt),
        response: row.response,
        bookedAppointmentId: row.bookedAppointmentId,
        messagePreview: row.messagePreview,
        createdAt: row.createdAt.toISOString(),
      }));
    });
  }

  async createTask(clinicId: string, input: RecallTaskCreate): Promise<RecallTask> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const patient = await tx.patient.findFirst({
        where: { id: input.patientId, clinicId, mergedIntoId: null },
        select: { id: true, fullName: true },
      });
      if (!patient) throw new NotFoundException("Bemor topilmadi.");
      const preference = await tx.patientContactPreference.findUnique({ where: { patientId: patient.id } });
      if (preference?.consentRecall === false || preference?.optedOutAt) {
        throw new BadRequestException("Bemor bu aloqa uchun rozilik bermagan.");
      }
      const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : new Date();
      const dedupeKey = input.dedupeKey ?? `${patient.id}:${input.reason}:${tashkentYmd(scheduledAt)}`;
      const existing = await tx.recallTask.findUnique({
        where: { clinicId_dedupeKey: { clinicId, dedupeKey } },
      });
      if (existing) return this.mapTask(existing, patient.fullName);
      const row = await tx.recallTask.create({
        data: {
          clinicId,
          patientId: patient.id,
          appointmentId: input.appointmentId ?? null,
          visitId: input.visitId ?? null,
          reason: input.reason,
          dedupeKey,
          scheduledAt,
          status: "pending",
        },
        include: { patient: { select: { fullName: true } } },
      });
      await tx.recallLog.create({
        data: {
          clinicId,
          taskId: row.id,
          patientId: patient.id,
          eventType: "recall.task.created",
          status: "pending",
          details: {},
        },
      });
      return this.mapTask(row, row.patient.fullName);
    });
  }

  async updateTask(clinicId: string, id: string, input: RecallTaskAction): Promise<RecallTask> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const existing = await tx.recallTask.findFirst({
        where: { id, clinicId },
        include: { patient: { select: { fullName: true } } },
      });
      if (!existing) throw new NotFoundException("Recall task topilmadi.");
      const row = await tx.recallTask.update({
        where: { id: existing.id },
        data: {
          ...(input.status ? { status: input.status } : {}),
          ...(input.response !== undefined ? { response: input.response } : {}),
          ...(input.messagePreview !== undefined ? { messagePreview: input.messagePreview } : {}),
          ...(input.bookedAppointmentId !== undefined ? { bookedAppointmentId: input.bookedAppointmentId, status: "booked" as const } : {}),
          ...(input.status === "sent" ? { attemptCount: existing.attemptCount + 1, lastContactedAt: new Date() } : {}),
        },
        include: { patient: { select: { fullName: true } } },
      });
      await tx.recallLog.create({
        data: {
          clinicId,
          taskId: row.id,
          patientId: row.patientId,
          eventType: "recall.task.updated",
          status: row.status,
          details: input.status ? { status: input.status } : {},
        },
      });
      return this.mapTask(row, row.patient.fullName);
    });
  }

  async previewMessage(clinicId: string, id: string): Promise<{ message: string }> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const row = await tx.recallTask.findFirst({
        where: { id, clinicId },
        include: { patient: { select: { fullName: true } } },
      });
      if (!row) throw new NotFoundException("Recall task topilmadi.");
      const firstName = row.patient.fullName.trim().split(/\s+/)[0] ?? "Assalomu alaykum";
      const message =
        row.reason === "cancelled_reschedule"
          ? `Assalomu alaykum, ${firstName}. Avvalgi qabulingizni boshqa sanaga ko'chirishni xohlasangiz, qulay vaqtlarni taklif qilamiz.`
          : `Assalomu alaykum, ${firstName}. Sizning shifokor belgilagan nazorat vaqtiga eslatib qo'ymoqchi edik. Sizga qulay bo'lsa, bo'sh vaqtlarni yuborishimiz mumkin.`;
      return { message };
    });
  }

  async listRules(clinicId: string): Promise<RecallRule[]> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      for (const reason of REASONS) {
        await tx.recallRule.upsert({
          where: { clinicId_reason: { clinicId, reason } },
          create: { clinicId, reason },
          update: {},
        });
      }
      const rows = await tx.recallRule.findMany({ where: { clinicId }, orderBy: { reason: "asc" } });
      return rows.map((row) => ({
        id: row.id,
        reason: row.reason,
        enabled: row.enabled,
        delayDays: row.delayDays,
        minIntervalDays: row.minIntervalDays,
        maxAttempts: row.maxAttempts,
        approvalMode: row.approvalMode as "manual" | "automatic",
        messageStyle: row.messageStyle as "professional" | "warm" | "concise",
        allowedChannels: (Array.isArray(row.allowedChannels) ? row.allowedChannels : ["telegram"]) as ("telegram" | "instagram")[],
        allowedTimeFrom: row.allowedTimeFrom,
        allowedTimeTo: row.allowedTimeTo,
      }));
    });
  }

  async updateRule(clinicId: string, reason: string, input: RecallRuleUpdate): Promise<RecallRule> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const row = await tx.recallRule.upsert({
        where: { clinicId_reason: { clinicId, reason } },
        create: { clinicId, reason, ...input },
        update: input,
      });
      return {
        id: row.id,
        reason: row.reason,
        enabled: row.enabled,
        delayDays: row.delayDays,
        minIntervalDays: row.minIntervalDays,
        maxAttempts: row.maxAttempts,
        approvalMode: row.approvalMode as "manual" | "automatic",
        messageStyle: row.messageStyle as "professional" | "warm" | "concise",
        allowedChannels: (Array.isArray(row.allowedChannels) ? row.allowedChannels : ["telegram"]) as ("telegram" | "instagram")[],
        allowedTimeFrom: row.allowedTimeFrom,
        allowedTimeTo: row.allowedTimeTo,
      };
    });
  }

  async updatePreferences(clinicId: string, patientId: string, input: RecallPreferences): Promise<RecallPreferences> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const patient = await tx.patient.findFirst({ where: { id: patientId, clinicId, mergedIntoId: null } });
      if (!patient) throw new NotFoundException("Bemor topilmadi.");
      const row = await tx.patientContactPreference.upsert({
        where: { patientId },
        create: {
          clinicId,
          patientId,
          allowedChannels: input.allowedChannels,
          consentRecall: input.consentRecall,
          consentSmartFill: input.consentSmartFill,
          optedOutAt: input.consentRecall || input.consentSmartFill ? null : new Date(),
        },
        update: {
          allowedChannels: input.allowedChannels,
          consentRecall: input.consentRecall,
          consentSmartFill: input.consentSmartFill,
          optedOutAt: input.consentRecall || input.consentSmartFill ? null : new Date(),
        },
      });
      return {
        allowedChannels: row.allowedChannels as RecallPreferences["allowedChannels"],
        consentRecall: row.consentRecall,
        consentSmartFill: row.consentSmartFill,
      };
    });
  }

  async generateTasks(clinicId: string): Promise<{ created: number }> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const now = new Date();
      const rules = await tx.recallRule.findMany({ where: { clinicId, enabled: true } });
      const ruleByReason = new Map(rules.map((rule) => [rule.reason, rule]));
      const longAbsence = new Date(now);
      longAbsence.setUTCDate(longAbsence.getUTCDate() - 180);
      const [noShows, cancellations, oldAppointments] = await Promise.all([
        tx.appointment.findMany({
          where: { clinicId, status: "no_show" },
          select: { id: true, patientId: true, startsAt: true },
          orderBy: { startsAt: "desc" },
        }),
        tx.appointment.findMany({
          where: { clinicId, status: "cancelled", cancelledReason: { not: null } },
          select: { id: true, patientId: true, startsAt: true },
          orderBy: { startsAt: "desc" },
        }),
        tx.appointment.findMany({
          where: { clinicId, status: "completed", startsAt: { lt: longAbsence } },
          select: { id: true, patientId: true, startsAt: true },
          distinct: ["patientId"],
          orderBy: { startsAt: "desc" },
        }),
      ]);
      let created = 0;
      const candidates = [
        ...noShows.map((row) => ({ patientId: row.patientId, appointmentId: row.id, startsAt: row.startsAt, reason: "no_show" as const })),
        ...cancellations.map((row) => ({ patientId: row.patientId, appointmentId: row.id, startsAt: row.startsAt, reason: "cancelled_reschedule" as const })),
        ...oldAppointments.map((row) => ({ patientId: row.patientId, appointmentId: row.id, startsAt: row.startsAt, reason: "long_absence" as const })),
      ];
      for (const candidate of candidates) {
        const rule = ruleByReason.get(candidate.reason);
        if (!rule) continue;
        const latestTask = await tx.recallTask.findFirst({
          where: { clinicId, patientId: candidate.patientId, reason: candidate.reason },
          orderBy: { lastContactedAt: "desc" },
          select: { attemptCount: true, lastContactedAt: true },
        });
        if (latestTask?.attemptCount && latestTask.attemptCount >= rule.maxAttempts) continue;
        if (
          latestTask?.lastContactedAt &&
          latestTask.lastContactedAt.getTime() + rule.minIntervalDays * 86_400_000 > now.getTime()
        ) continue;
        const preference = await tx.patientContactPreference.findUnique({ where: { patientId: candidate.patientId } });
        if (preference?.consentRecall === false || preference?.optedOutAt) continue;
        const dedupeKey = `${candidate.patientId}:${candidate.reason}:${candidate.appointmentId}`;
        const existing = await tx.recallTask.findUnique({
          where: { clinicId_dedupeKey: { clinicId, dedupeKey } },
        });
        if (existing) continue;
        await tx.recallTask.create({
          data: {
            clinicId,
            patientId: candidate.patientId,
            appointmentId: candidate.appointmentId,
            reason: candidate.reason,
            dedupeKey,
            scheduledAt: new Date(
              Math.max(now.getTime(), candidate.startsAt.getTime() + rule.delayDays * 86_400_000),
            ),
            status: "pending",
          },
        });
        created += 1;
      }
      return { created };
    });
  }

  async sendTask(clinicId: string, id: string): Promise<{ status: "sent" | "failed" | "skipped"; message: string }> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const task = await tx.recallTask.findFirst({
        where: { id, clinicId },
        include: { patient: { select: { fullName: true } } },
      });
      if (!task) throw new NotFoundException("Recall task topilmadi.");
      if (task.status === "sent" && task.externalMessageId) {
        return { status: "sent", message: "Xabar allaqachon yuborilgan." };
      }
      const preference = await tx.patientContactPreference.findUnique({ where: { patientId: task.patientId } });
      if (preference?.consentRecall === false || preference?.optedOutAt) {
        await tx.recallTask.update({ where: { id: task.id }, data: { status: "opted_out" } });
        await tx.recallLog.create({
          data: { clinicId, taskId: task.id, patientId: task.patientId, eventType: "recall.send", status: "skipped", details: {} },
        });
        return { status: "skipped", message: "Bemor aloqa qilishni rad etgan." };
      }

      const firstName = task.patient.fullName.trim().split(/\s+/)[0] ?? "Assalomu alaykum";
      const text = task.reason === "cancelled_reschedule"
        ? `Assalomu alaykum, ${firstName}. Avvalgi qabulingizni boshqa sanaga ko'chirishni xohlasangiz, qulay vaqtlarni taklif qilamiz.`
        : `Assalomu alaykum, ${firstName}. Sizning shifokor belgilagan nazorat vaqtiga eslatib qo'ymoqchi edik. Qulay bo'lsa, bo'sh vaqtlarni yuborishimiz mumkin.`;
      const identity = await tx.channelIdentity.findFirst({
        where: { clinicId, patientId: task.patientId },
        include: { channelAccount: true },
        orderBy: { updatedAt: "desc" },
      });
      if (!identity) {
        await tx.recallTask.update({
          where: { id: task.id },
          data: { status: "failed", deliveryStatus: "failed", deliveryError: "channel_identity_missing" },
        });
        return { status: "failed", message: "Bemor uchun ishlaydigan aloqa kanali topilmadi." };
      }
      const channel = await tx.channelConnection.findFirst({
        where: { clinicId, channel: "telegram_business", status: "active" },
        orderBy: { updatedAt: "desc" },
      });
      if (!channel?.businessConnectionId) {
        await tx.recallTask.update({
          where: { id: task.id },
          data: { status: "failed", deliveryStatus: "failed", deliveryError: "telegram_connection_inactive" },
        });
        return { status: "failed", message: "Telegram Business integratsiyasi faol emas." };
      }
      try {
        const adapter = createTelegramBusinessAdapterFromEnv();
        const delivered = await adapter.sendText({
          chatId: identity.externalUserId,
          text,
          businessConnectionId: channel.businessConnectionId,
        });
        await tx.recallTask.update({
          where: { id: task.id },
          data: {
            status: "sent",
            attemptCount: { increment: 1 },
            lastContactedAt: new Date(),
            messagePreview: text,
            deliveryStatus: "sent",
            externalMessageId: delivered.externalMessageId,
            deliveryError: null,
            nextRetryAt: null,
          },
        });
        await tx.recallLog.create({
          data: {
            clinicId,
            taskId: task.id,
            patientId: task.patientId,
            eventType: "recall.send",
            channel: "telegram",
            status: "sent",
            details: { externalMessageId: delivered.externalMessageId },
          },
        });
        return { status: "sent", message: "Xabar Telegram orqali yuborildi." };
      } catch (error) {
        const nextRetryAt =
          task.attemptCount < 3 ? new Date(Date.now() + 15 * 60_000) : null;
        await tx.recallTask.update({
          where: { id: task.id },
          data: {
            status: "failed",
            attemptCount: { increment: 1 },
            lastContactedAt: new Date(),
            deliveryStatus: "failed",
            deliveryError: error instanceof Error ? "telegram_provider_error" : "unknown_provider_error",
            nextRetryAt,
          },
        });
        await tx.recallLog.create({
          data: { clinicId, taskId: task.id, patientId: task.patientId, eventType: "recall.send", channel: "telegram", status: "failed", details: {} },
        });
        return { status: "failed", message: "Xabar yuborilmadi. Telegram integratsiyasini tekshiring." };
      }
    });
  }

  async stats(clinicId: string): Promise<{
    callablePatients: number; dueToday: number; sent: number; booked: number;
    returnedPatients: number; realizedRevenueUzs: number; pendingRevenueUzs: number;
  }> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const now = new Date();
      const today = new Date(now);
      today.setUTCHours(0, 0, 0, 0);
      const tomorrow = new Date(today);
      tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
      const [callable, due, sent, bookedTasks, bookedAppointments] = await Promise.all([
        tx.recallTask.count({ where: { clinicId, status: { in: ["pending","approved","awaiting_approval"] } } }),
        tx.recallTask.count({ where: { clinicId, scheduledAt: { gte: today, lt: tomorrow } } }),
        tx.recallTask.count({ where: { clinicId, status: "sent" } }),
        tx.recallTask.findMany({ where: { clinicId, status: "booked", bookedAppointmentId: { not: null } }, select: { bookedAppointmentId: true } }),
        tx.appointment.findMany({ where: { clinicId, status: "completed" }, select: { id: true, paidAmountUzs: true, debtAmountUzs: true } }),
      ]);
      const recallAppointmentIds = new Set(bookedTasks.map((task) => task.bookedAppointmentId).filter((id): id is string => Boolean(id)));
      const recallAppointments = bookedAppointments.filter((appointment) => recallAppointmentIds.has(appointment.id));
      return {
        callablePatients: callable,
        dueToday: due,
        sent,
        booked: recallAppointments.length,
        returnedPatients: recallAppointments.length,
        realizedRevenueUzs: recallAppointments.reduce((sum, appointment) => sum + appointment.paidAmountUzs, 0),
        pendingRevenueUzs: recallAppointments.reduce((sum, appointment) => sum + appointment.debtAmountUzs, 0),
      };
    });
  }

  private mapTask(row: {
    id: string; patientId: string; appointmentId: string | null; reason: string;
    scheduledAt: Date; status: RecallTask["status"]; attemptCount: number;
    lastContactedAt: Date | null; response: string | null; bookedAppointmentId: string | null;
    messagePreview: string | null; createdAt: Date;
  }, patientName: string): RecallTask {
    return {
      id: row.id,
      patientId: row.patientId,
      patientName,
      appointmentId: row.appointmentId,
      reason: row.reason,
      scheduledAt: row.scheduledAt.toISOString(),
      status: row.status,
      attemptCount: row.attemptCount,
      lastContactedAt: iso(row.lastContactedAt),
      response: row.response,
      bookedAppointmentId: row.bookedAppointmentId,
      messagePreview: row.messagePreview,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
