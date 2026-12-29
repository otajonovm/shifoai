import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { createTelegramBusinessAdapterFromEnv } from "@shifoai/channels";
import { withClinic, type ClinicTransaction, type PrismaClient } from "@shifoai/db";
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
  "unfinished_treatment",
  "overdue_control",
  "cancelled_reschedule",
  "no_show",
  "long_absence",
  "planned_service",
] as const;

const SENDABLE_STATUSES = new Set(["approved", "failed"]);

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

function channelsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function tashkentHm(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tashkent",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

function withinContactHours(now: Date, from: string, to: string): boolean {
  const current = tashkentHm(now);
  return current >= from && current <= to;
}

function hasRecallConsent(
  preference: { consentRecall: boolean; optedOutAt: Date | null; allowedChannels: unknown } | null,
): boolean {
  return Boolean(
    preference &&
      preference.consentRecall === true &&
      !preference.optedOutAt &&
      channelsOf(preference.allowedChannels).includes("telegram"),
  );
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
      return rows.map((row) => this.mapTask(row, row.patient.fullName));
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
      if (!hasRecallConsent(preference)) {
        throw new BadRequestException("Bemor Recall aloqasiga rozilik bermagan.");
      }
      if (input.appointmentId) {
        await this.requirePatientAppointment(tx, clinicId, patient.id, input.appointmentId);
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
      return this.mapTask(row, patient.fullName);
    });
  }

  async updateTask(clinicId: string, id: string, input: RecallTaskAction): Promise<RecallTask> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const existing = await tx.recallTask.findFirst({
        where: { id, clinicId },
        include: { patient: { select: { fullName: true } } },
      });
      if (!existing) throw new NotFoundException("Recall task topilmadi.");
      if (input.bookedAppointmentId) {
        await this.requirePatientAppointment(tx, clinicId, existing.patientId, input.bookedAppointmentId);
      }
      const row = await tx.recallTask.update({
        where: { id: existing.id },
        data: {
          ...(input.status ? { status: input.status } : {}),
          ...(input.response !== undefined ? { response: input.response } : {}),
          ...(input.messagePreview !== undefined ? { messagePreview: input.messagePreview } : {}),
          ...(input.bookedAppointmentId !== undefined
            ? { bookedAppointmentId: input.bookedAppointmentId, status: "booked" as const }
            : {}),
        },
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
      return this.mapTask(row, existing.patient.fullName);
    });
  }

  async previewMessage(clinicId: string, id: string): Promise<{ message: string }> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const row = await tx.recallTask.findFirst({
        where: { id, clinicId },
        include: { patient: { select: { fullName: true } } },
      });
      if (!row) throw new NotFoundException("Recall task topilmadi.");
      return { message: row.messagePreview?.trim() || this.defaultMessage(row.patient.fullName, row.reason) };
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
      return rows.map((row) => this.mapRule(row));
    });
  }

  async updateRule(clinicId: string, reason: string, input: RecallRuleUpdate): Promise<RecallRule> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const row = await tx.recallRule.upsert({
        where: { clinicId_reason: { clinicId, reason } },
        create: { clinicId, reason, ...input },
        update: input,
      });
      return this.mapRule(row);
    });
  }

  async listPreferences(
    clinicId: string,
  ): Promise<Array<RecallPreferences & { patientId: string; patientName: string }>> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const patients = await tx.patient.findMany({
        where: { clinicId, mergedIntoId: null },
        select: { id: true, fullName: true },
        orderBy: { fullName: "asc" },
        take: 50,
      });
      const preferences = await tx.patientContactPreference.findMany({
        where: { clinicId, patientId: { in: patients.map((patient) => patient.id) } },
      });
      const byPatient = new Map(preferences.map((row) => [row.patientId, row]));
      return patients.map((patient) => {
        const preference = byPatient.get(patient.id);
        return {
          patientId: patient.id,
          patientName: patient.fullName,
          allowedChannels: (channelsOf(preference?.allowedChannels).length
            ? channelsOf(preference?.allowedChannels)
            : ["telegram"]) as RecallPreferences["allowedChannels"],
          consentRecall: preference?.consentRecall === true,
          consentSmartFill: preference?.consentSmartFill === true,
        };
      });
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
      for (const reason of REASONS) {
        await tx.recallRule.upsert({
          where: { clinicId_reason: { clinicId, reason } },
          create: { clinicId, reason },
          update: {},
        });
      }
      const rules = await tx.recallRule.findMany({ where: { clinicId, enabled: true } });
      const ruleByReason = new Map(rules.map((rule) => [rule.reason, rule]));
      const longAbsence = new Date(now.getTime() - 180 * 86_400_000);
      const activePatient = { clinicId, mergedIntoId: null };
      const [noShows, cancellations, completed] = await Promise.all([
        tx.appointment.findMany({
          where: { clinicId, status: "no_show", patient: activePatient },
          select: { id: true, patientId: true, startsAt: true },
          orderBy: { startsAt: "desc" },
        }),
        tx.appointment.findMany({
          where: { clinicId, status: "cancelled", patient: activePatient },
          select: { id: true, patientId: true, startsAt: true },
          orderBy: { startsAt: "desc" },
        }),
        tx.appointment.findMany({
          where: { clinicId, status: "completed", patient: activePatient },
          select: { id: true, patientId: true, startsAt: true },
          orderBy: { startsAt: "desc" },
        }),
      ]);
      const latestCompleted = new Map<string, { id: string; patientId: string; startsAt: Date }>();
      for (const row of completed) {
        if (!latestCompleted.has(row.patientId)) latestCompleted.set(row.patientId, row);
      }
      const longAbsenceRows = [...latestCompleted.values()].filter((row) => row.startsAt < longAbsence);
      let created = 0;
      const candidates = [
        ...noShows.map((row) => ({ ...row, appointmentId: row.id, reason: "no_show" as const })),
        ...cancellations.map((row) => ({ ...row, appointmentId: row.id, reason: "cancelled_reschedule" as const })),
        ...longAbsenceRows.map((row) => ({ ...row, appointmentId: row.id, reason: "long_absence" as const })),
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
        ) {
          continue;
        }
        const preference = await tx.patientContactPreference.findUnique({ where: { patientId: candidate.patientId } });
        if (!hasRecallConsent(preference)) continue;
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
            scheduledAt: new Date(Math.max(now.getTime(), candidate.startsAt.getTime() + rule.delayDays * 86_400_000)),
            status: "pending",
          },
        });
        created += 1;
      }
      return { created };
    });
  }

  async sendTask(clinicId: string, id: string): Promise<{ status: "sent" | "failed" | "skipped"; message: string }> {
    const claimed = await withClinic(this.prisma, clinicId, async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${clinicId}:${id}`}))`;
      const task = await tx.recallTask.findFirst({
        where: { id, clinicId },
        include: { patient: { select: { fullName: true, mergedIntoId: true } } },
      });
      if (!task) throw new NotFoundException("Recall task topilmadi.");
      if (task.status === "sent" && task.externalMessageId) {
        return { kind: "done" as const, status: "sent" as const, message: "Xabar allaqachon yuborilgan." };
      }
      if (task.deliveryStatus === "sending") {
        return { kind: "done" as const, status: "skipped" as const, message: "Xabar yuborilmoqda." };
      }
      if (!SENDABLE_STATUSES.has(task.status) && task.status !== "pending") {
        return { kind: "done" as const, status: "skipped" as const, message: "Bu vazifani yuborib bo'lmaydi." };
      }
      if (task.patient.mergedIntoId) {
        return { kind: "done" as const, status: "skipped" as const, message: "Birlashtirilgan bemorga yuborilmaydi." };
      }
      const rule = await tx.recallRule.findUnique({
        where: { clinicId_reason: { clinicId, reason: task.reason } },
      });
      if (!rule?.enabled) {
        return { kind: "done" as const, status: "skipped" as const, message: "Bu Recall qoidasi o'chirilgan." };
      }
      if (rule.approvalMode === "manual" && task.status !== "approved" && task.status !== "failed") {
        return { kind: "done" as const, status: "skipped" as const, message: "Avval vazifani tasdiqlang." };
      }
      if (task.scheduledAt.getTime() > Date.now()) {
        return { kind: "done" as const, status: "skipped" as const, message: "Vazifa vaqti hali kelmagan." };
      }
      if (task.attemptCount >= rule.maxAttempts) {
        return { kind: "done" as const, status: "skipped" as const, message: "Urinishlar limiti tugagan." };
      }
      if (
        task.lastContactedAt &&
        task.lastContactedAt.getTime() + rule.minIntervalDays * 86_400_000 > Date.now() &&
        task.status !== "failed"
      ) {
        return { kind: "done" as const, status: "skipped" as const, message: "Minimal interval hali o'tmagan." };
      }
      if (!withinContactHours(new Date(), rule.allowedTimeFrom, rule.allowedTimeTo)) {
        return { kind: "done" as const, status: "skipped" as const, message: "Hozir aloqa vaqti emas." };
      }
      if (!channelsOf(rule.allowedChannels).includes("telegram")) {
        return { kind: "done" as const, status: "skipped" as const, message: "Qoida Telegram kanalini ruxsat etmagan." };
      }
      const preference = await tx.patientContactPreference.findUnique({ where: { patientId: task.patientId } });
      if (!hasRecallConsent(preference)) {
        await tx.recallTask.update({ where: { id: task.id }, data: { status: "opted_out" } });
        await tx.recallLog.create({
          data: { clinicId, taskId: task.id, patientId: task.patientId, eventType: "recall.send", status: "skipped", details: {} },
        });
        return { kind: "done" as const, status: "skipped" as const, message: "Bemor aloqa qilishga rozilik bermagan." };
      }
      const identity = await tx.channelIdentity.findFirst({
        where: { clinicId, patientId: task.patientId, channelAccount: { kind: "telegram" } },
        orderBy: { updatedAt: "desc" },
      });
      if (!identity) {
        await tx.recallTask.update({
          where: { id: task.id },
          data: { status: "failed", deliveryStatus: "failed", deliveryError: "channel_identity_missing" },
        });
        return { kind: "done" as const, status: "failed" as const, message: "Bemor uchun Telegram kanali topilmadi." };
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
        return { kind: "done" as const, status: "failed" as const, message: "Telegram Business integratsiyasi faol emas." };
      }
      const claimedRow = await tx.recallTask.updateMany({
        where: { id: task.id, clinicId, deliveryStatus: { not: "sending" } },
        data: { deliveryStatus: "sending" },
      });
      if (claimedRow.count !== 1) {
        return { kind: "done" as const, status: "skipped" as const, message: "Xabar yuborilmoqda." };
      }
      return {
        kind: "send" as const,
        taskId: task.id,
        patientId: task.patientId,
        attemptCount: task.attemptCount,
        text: task.messagePreview?.trim() || this.defaultMessage(task.patient.fullName, task.reason),
        chatId: identity.externalUserId,
        businessConnectionId: channel.businessConnectionId,
      };
    });

    if (claimed.kind === "done") {
      return { status: claimed.status, message: claimed.message };
    }

    try {
      const adapter = createTelegramBusinessAdapterFromEnv();
      const delivered = await adapter.sendText({
        chatId: claimed.chatId,
        text: claimed.text,
        businessConnectionId: claimed.businessConnectionId,
      });
      await withClinic(this.prisma, clinicId, async (tx) => {
        await tx.recallTask.update({
          where: { id: claimed.taskId },
          data: {
            status: "sent",
            attemptCount: { increment: 1 },
            lastContactedAt: new Date(),
            messagePreview: claimed.text,
            deliveryStatus: "sent",
            externalMessageId: delivered.externalMessageId,
            deliveryError: null,
            nextRetryAt: null,
          },
        });
        await tx.recallLog.create({
          data: {
            clinicId,
            taskId: claimed.taskId,
            patientId: claimed.patientId,
            eventType: "recall.send",
            channel: "telegram",
            status: "sent",
            details: { externalMessageId: delivered.externalMessageId },
          },
        });
      });
      return { status: "sent", message: "Xabar Telegram orqali yuborildi." };
    } catch {
      await withClinic(this.prisma, clinicId, async (tx) => {
        const nextRetryAt = claimed.attemptCount < 3 ? new Date(Date.now() + 15 * 60_000) : null;
        await tx.recallTask.update({
          where: { id: claimed.taskId },
          data: {
            status: "failed",
            attemptCount: { increment: 1 },
            lastContactedAt: new Date(),
            deliveryStatus: "failed",
            deliveryError: "telegram_provider_error",
            nextRetryAt,
          },
        });
        await tx.recallLog.create({
          data: {
            clinicId,
            taskId: claimed.taskId,
            patientId: claimed.patientId,
            eventType: "recall.send",
            channel: "telegram",
            status: "failed",
            details: {},
          },
        });
      });
      return { status: "failed", message: "Xabar yuborilmadi. Telegram integratsiyasini tekshiring." };
    }
  }

  async stats(clinicId: string): Promise<{
    callablePatients: number;
    dueToday: number;
    sent: number;
    booked: number;
    returnedPatients: number;
    realizedRevenueUzs: number;
    pendingRevenueUzs: number;
  }> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const todayYmd = tashkentYmd(new Date());
      const today = new Date(`${todayYmd}T00:00:00+05:00`);
      const tomorrow = new Date(today.getTime() + 86_400_000);
      const [callable, due, sent, bookedTasks] = await Promise.all([
        tx.recallTask.count({ where: { clinicId, status: { in: ["pending", "approved", "awaiting_approval"] } } }),
        tx.recallTask.count({ where: { clinicId, scheduledAt: { gte: today, lt: tomorrow } } }),
        tx.recallTask.count({ where: { clinicId, status: "sent" } }),
        tx.recallTask.findMany({
          where: { clinicId, bookedAppointmentId: { not: null } },
          select: { patientId: true, bookedAppointmentId: true },
        }),
      ]);
      const appointmentIds = bookedTasks
        .map((task) => task.bookedAppointmentId)
        .filter((id): id is string => Boolean(id));
      const appointments = appointmentIds.length
        ? await tx.appointment.findMany({
            where: { clinicId, id: { in: appointmentIds } },
            select: { id: true, patientId: true, status: true, paidAmountUzs: true, debtAmountUzs: true },
          })
        : [];
      const completed = appointments.filter((appointment) => appointment.status === "completed");
      return {
        callablePatients: callable,
        dueToday: due,
        sent,
        booked: appointments.length,
        returnedPatients: new Set(completed.map((appointment) => appointment.patientId)).size,
        realizedRevenueUzs: completed.reduce((sum, appointment) => sum + appointment.paidAmountUzs, 0),
        pendingRevenueUzs: appointments.reduce((sum, appointment) => sum + appointment.debtAmountUzs, 0),
      };
    });
  }

  private async requirePatientAppointment(
    tx: ClinicTransaction,
    clinicId: string,
    patientId: string,
    appointmentId: string,
  ): Promise<void> {
    const appointment = await tx.appointment.findFirst({
      where: { id: appointmentId, clinicId, patientId },
      select: { id: true },
    });
    if (!appointment) throw new BadRequestException("Qabul shu bemor va klinikaga tegishli emas.");
  }

  private defaultMessage(fullName: string, reason: string): string {
    const firstName = fullName.trim().split(/\s+/)[0] ?? "Assalomu alaykum";
    return reason === "cancelled_reschedule"
      ? `Assalomu alaykum, ${firstName}. Avvalgi qabulingizni boshqa sanaga ko'chirishni xohlasangiz, qulay vaqtlarni taklif qilamiz.`
      : `Assalomu alaykum, ${firstName}. Sizning shifokor belgilagan nazorat vaqtiga eslatib qo'ymoqchi edik. Qulay bo'lsa, bo'sh vaqtlarni yuborishimiz mumkin.`;
  }

  private mapRule(row: {
    id: string;
    reason: string;
    enabled: boolean;
    delayDays: number;
    minIntervalDays: number;
    maxAttempts: number;
    approvalMode: string;
    messageStyle: string;
    allowedChannels: unknown;
    allowedTimeFrom: string;
    allowedTimeTo: string;
  }): RecallRule {
    return {
      id: row.id,
      reason: row.reason,
      enabled: row.enabled,
      delayDays: row.delayDays,
      minIntervalDays: row.minIntervalDays,
      maxAttempts: row.maxAttempts,
      approvalMode: row.approvalMode as "manual" | "automatic",
      messageStyle: row.messageStyle as "professional" | "warm" | "concise",
      allowedChannels: (channelsOf(row.allowedChannels).length ? channelsOf(row.allowedChannels) : ["telegram"]) as (
        | "telegram"
        | "instagram"
      )[],
      allowedTimeFrom: row.allowedTimeFrom,
      allowedTimeTo: row.allowedTimeTo,
    };
  }

  private mapTask(
    row: {
      id: string;
      patientId: string;
      appointmentId: string | null;
      reason: string;
      scheduledAt: Date;
      status: RecallTask["status"];
      attemptCount: number;
      lastContactedAt: Date | null;
      response: string | null;
      bookedAppointmentId: string | null;
      messagePreview: string | null;
      createdAt: Date;
    },
    patientName: string,
  ): RecallTask {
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
