import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  doctorAlertKeyboard,
  doctorBotTokenFromEnv,
  formatDoctorAlert,
  sendDoctorTelegramMessage,
  webAppUrlFromEnv,
  type DoctorAlertEvent,
} from "@shifoai/ai";
import type { ClinicTransaction } from "@shifoai/db";
import { withClinic, type PrismaClient } from "@shifoai/db";
import type {
  AiUsageSummary,
  NotificationDelivery,
  NotificationEventType,
  NotificationSettings,
  NotificationSettingsUpdate,
  NotificationTestResponse,
} from "@shifoai/schemas";
import { PRISMA } from "../../common/prisma.module.js";
import {
  getDoctorNotificationsQueue,
  jobPriorityForEvent,
  type DoctorNotificationJob,
} from "./doctor-notification.queue.js";
import {
  toApiDeliveryStatus,
  toApiEvent,
  toDbEvent,
  type DbDeliveryStatus,
  type DbNotificationEvent,
} from "./notification-mappers.js";

const DOCTOR_CHANNEL = "DOCTOR_TELEGRAM";

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async getSettings(clinicId: string): Promise<NotificationSettings> {
    const clinic = await withClinic(this.prisma, clinicId, (tx) =>
      tx.clinic.findFirstOrThrow({ where: { id: clinicId } }),
    );
    return {
      doctorTelegramChatId: clinic.doctorTelegramChatId,
      notifyOnBooking: clinic.notifyOnBooking,
      notifyOnHandoff: clinic.notifyOnHandoff,
      notifyOnEmergency: clinic.notifyOnEmergency,
      notifyMorningDigest: clinic.notifyMorningDigest,
      notifyEveningDigest: clinic.notifyEveningDigest,
      morningDigestTime: clinic.morningDigestTime,
      eveningDigestTime: clinic.eveningDigestTime,
      aiEnabled: clinic.aiEnabled,
      dailyAiRunLimit: clinic.dailyAiRunLimit,
    };
  }

  async updateSettings(
    clinicId: string,
    userId: string,
    input: NotificationSettingsUpdate,
  ): Promise<NotificationSettings> {
    const clinic = await withClinic(this.prisma, clinicId, async (tx) => {
      const updated = await tx.clinic.update({
        where: { id: clinicId },
        data: {
          ...(input.doctorTelegramChatId !== undefined
            ? { doctorTelegramChatId: input.doctorTelegramChatId }
            : {}),
          ...(input.notifyOnBooking !== undefined
            ? { notifyOnBooking: input.notifyOnBooking }
            : {}),
          ...(input.notifyOnHandoff !== undefined
            ? { notifyOnHandoff: input.notifyOnHandoff }
            : {}),
          ...(input.notifyOnEmergency !== undefined
            ? { notifyOnEmergency: input.notifyOnEmergency }
            : {}),
          ...(input.notifyMorningDigest !== undefined
            ? { notifyMorningDigest: input.notifyMorningDigest }
            : {}),
          ...(input.notifyEveningDigest !== undefined
            ? { notifyEveningDigest: input.notifyEveningDigest }
            : {}),
          ...(input.morningDigestTime !== undefined
            ? { morningDigestTime: input.morningDigestTime }
            : {}),
          ...(input.eveningDigestTime !== undefined
            ? { eveningDigestTime: input.eveningDigestTime }
            : {}),
          ...(input.aiEnabled !== undefined ? { aiEnabled: input.aiEnabled } : {}),
          ...(input.dailyAiRunLimit !== undefined
            ? { dailyAiRunLimit: input.dailyAiRunLimit }
            : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId: userId,
          action: "settings.notifications.update",
          entityType: "clinic",
          entityId: clinicId,
          metadata: input,
        },
      });
      return updated;
    });
    return {
      doctorTelegramChatId: clinic.doctorTelegramChatId,
      notifyOnBooking: clinic.notifyOnBooking,
      notifyOnHandoff: clinic.notifyOnHandoff,
      notifyOnEmergency: clinic.notifyOnEmergency,
      notifyMorningDigest: clinic.notifyMorningDigest,
      notifyEveningDigest: clinic.notifyEveningDigest,
      morningDigestTime: clinic.morningDigestTime,
      eveningDigestTime: clinic.eveningDigestTime,
      aiEnabled: clinic.aiEnabled,
      dailyAiRunLimit: clinic.dailyAiRunLimit,
    };
  }

  async getAiUsage(clinicId: string): Promise<AiUsageSummary> {
    const now = new Date();
    const dayStart = startOfUtcDayForTz(now, "Asia/Tashkent");
    const monthStart = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    return withClinic(this.prisma, clinicId, async (tx) => {
      const clinic = await tx.clinic.findFirstOrThrow({ where: { id: clinicId } });
      const [todayRuns, monthRuns, deliveries] = await Promise.all([
        tx.aiRun.findMany({
          where: { clinicId, createdAt: { gte: dayStart } },
          select: {
            totalTokens: true,
            promptTokens: true,
            completionTokens: true,
            estimatedCostUsd: true,
            inputTokens: true,
            outputTokens: true,
          },
        }),
        tx.aiRun.findMany({
          where: { clinicId, createdAt: { gte: monthStart } },
          select: {
            totalTokens: true,
            promptTokens: true,
            completionTokens: true,
            estimatedCostUsd: true,
            inputTokens: true,
            outputTokens: true,
          },
        }),
        tx.notificationDelivery.findMany({
          where: { clinicId },
          orderBy: { createdAt: "desc" },
          take: 20,
        }),
      ]);

      return {
        todayRuns: todayRuns.length,
        todayTokens: sumTokens(todayRuns),
        todayEstimatedUsd: sumUsd(todayRuns),
        last30DaysRuns: monthRuns.length,
        last30DaysTokens: sumTokens(monthRuns),
        last30DaysEstimatedUsd: sumUsd(monthRuns),
        dailyAiRunLimit: clinic.dailyAiRunLimit,
        aiEnabled: clinic.aiEnabled,
        recentDeliveries: deliveries.map(mapDelivery),
      };
    });
  }

  async enqueueDoctorAlert(params: {
    clinicId: string;
    eventType: NotificationEventType;
    patientLabel?: string | null;
    detail?: string | null;
    whenLabel?: string | null;
    processInline?: boolean;
    conversationId?: string | null;
    appointmentId?: string | null;
  }): Promise<{ deliveryId: string; status: DbDeliveryStatus }> {
    const clinic = await withClinic(this.prisma, params.clinicId, (tx) =>
      tx.clinic.findFirstOrThrow({ where: { id: params.clinicId } }),
    );
    const recipientChatId = await withClinic(this.prisma, params.clinicId, (tx) =>
      resolveDoctorRecipientChatId(tx, params.clinicId, clinic.doctorTelegramChatId),
    );

    const enabled =
      (params.eventType === "NEW_AI_BOOKING" && clinic.notifyOnBooking) ||
      (params.eventType === "HANDOFF_REQUESTED" && clinic.notifyOnHandoff) ||
      (params.eventType === "EMERGENCY_103" && clinic.notifyOnEmergency);

    const text = formatDoctorAlert({
      eventType: params.eventType as DoctorAlertEvent,
      clinicName: clinic.name,
      patientLabel: params.patientLabel,
      detail: params.detail,
      whenLabel: params.whenLabel,
    });
    const summary = text.split("\n")[0] ?? params.eventType;

    if (!enabled) {
      const skipped = await withClinic(this.prisma, params.clinicId, (tx) =>
        tx.notificationDelivery.create({
          data: {
            clinicId: params.clinicId,
            eventType: toDbEvent(params.eventType),
            channel: DOCTOR_CHANNEL,
            recipientId: recipientChatId,
            payloadSummary: summary,
            status: "skipped",
            attempts: 0,
            lastError: "Notification disabled in clinic settings",
          },
        }),
      );
      return { deliveryId: skipped.id, status: "skipped" };
    }

    const delivery = await withClinic(this.prisma, params.clinicId, (tx) =>
      tx.notificationDelivery.create({
        data: {
          clinicId: params.clinicId,
          eventType: toDbEvent(params.eventType),
          channel: DOCTOR_CHANNEL,
          recipientId: recipientChatId,
          payloadSummary: summary,
          status: "queued",
          attempts: 0,
        },
      }),
    );

    if (params.processInline) {
      const status = await this.processDelivery(delivery.id, params.clinicId, text, {
        conversationId: params.conversationId,
        appointmentId: params.appointmentId,
        eventType: params.eventType,
      });
      return { deliveryId: delivery.id, status };
    }

    try {
      const queue = getDoctorNotificationsQueue();
      const job: DoctorNotificationJob = {
        deliveryId: delivery.id,
        clinicId: params.clinicId,
        eventType: params.eventType,
        conversationId: params.conversationId,
        appointmentId: params.appointmentId,
      };
      await queue.add("notify", job, {
        jobId: delivery.id,
        priority: jobPriorityForEvent(params.eventType),
      });
    } catch (error) {
      this.logger.warn(
        `Queue enqueue failed for ${delivery.id}; processing inline: ${
          error instanceof Error ? error.message : "unknown"
        }`,
      );
      const status = await this.processDelivery(delivery.id, params.clinicId, text, {
        conversationId: params.conversationId,
        appointmentId: params.appointmentId,
        eventType: params.eventType,
      });
      return { deliveryId: delivery.id, status };
    }

    return { deliveryId: delivery.id, status: "queued" };
  }

  async sendTest(clinicId: string): Promise<NotificationTestResponse> {
    const result = await this.enqueueDoctorAlert({
      clinicId,
      eventType: "HANDOFF_REQUESTED",
      patientLabel: "Test",
      detail: "Sozlamalardan yuborilgan test xabar",
      processInline: true,
    });

    if (result.status === "sent") {
      return {
        status: "sent",
        message: "Test xabar yuborildi.",
        deliveryId: result.deliveryId,
      };
    }
    if (result.status === "skipped") {
      return {
        status: "skipped",
        message:
          "Yuborilmadi: DOCTOR_BOT_TOKEN yoki doctorTelegramChatId sozlanmagan / o'chirilgan.",
        deliveryId: result.deliveryId,
      };
    }
    return {
      status: "failed",
      message: "Test xabarni yuborib bo'lmadi.",
      deliveryId: result.deliveryId,
    };
  }

  async processDelivery(
    deliveryId: string,
    clinicId: string,
    preparedText?: string,
    links?: {
      conversationId?: string | null;
      appointmentId?: string | null;
      eventType?: NotificationEventType;
    },
  ): Promise<DbDeliveryStatus> {
    const row = await withClinic(this.prisma, clinicId, async (tx) => {
      const delivery = await tx.notificationDelivery.findFirst({
        where: { id: deliveryId, clinicId },
      });
      if (!delivery) return null;
      const clinic = await tx.clinic.findFirstOrThrow({ where: { id: clinicId } });
      return { delivery, clinic };
    });
    if (!row) return "failed";

    const text =
      preparedText ??
      formatDoctorAlert({
        eventType: toApiEvent(row.delivery.eventType as DbNotificationEvent),
        clinicName: row.clinic.name,
        detail: row.delivery.payloadSummary,
      });

    const chatId = await withClinic(this.prisma, clinicId, (tx) =>
      resolveDoctorRecipientChatId(tx, clinicId, row.clinic.doctorTelegramChatId),
    );
    const eventType =
      links?.eventType ?? toApiEvent(row.delivery.eventType as DbNotificationEvent);
    const send = await sendDoctorTelegramMessage({
      token: doctorBotTokenFromEnv(),
      chatId,
      text,
      replyMarkup: doctorAlertKeyboard({
        webAppUrl: webAppUrlFromEnv(),
        eventType,
        conversationId: links?.conversationId,
        appointmentId: links?.appointmentId,
      }),
    });

    const nextStatus: DbDeliveryStatus =
      send.status === "sent" ? "sent" : send.status === "skipped" ? "skipped" : "failed";

    await withClinic(this.prisma, clinicId, (tx) =>
      tx.notificationDelivery.update({
        where: { id: deliveryId },
        data: {
          status: nextStatus,
          attempts: { increment: 1 },
          lastError: send.status === "sent" ? null : send.reason,
          sentAt: send.status === "sent" ? new Date() : null,
          recipientId: chatId,
        },
      }),
    );

    if (send.status === "failed") {
      throw new Error(send.reason);
    }
    return nextStatus;
  }
}

export async function resolveDoctorRecipientChatId(
  tx: ClinicTransaction,
  clinicId: string,
  fallbackChatId: string | null,
): Promise<string | null> {
  const owner = await tx.user.findFirst({
    where: { clinicId, role: "OWNER", isActive: true, telegramChatId: { not: null } },
    select: { telegramChatId: true },
    orderBy: { createdAt: "asc" },
  });
  if (owner?.telegramChatId != null) return String(owner.telegramChatId);
  const doctor = await tx.user.findFirst({
    where: { clinicId, isActive: true, telegramChatId: { not: null } },
    select: { telegramChatId: true },
    orderBy: { createdAt: "asc" },
  });
  if (doctor?.telegramChatId != null) return String(doctor.telegramChatId);
  return fallbackChatId;
}

function mapDelivery(row: {
  id: string;
  eventType: DbNotificationEvent;
  channel: string;
  status: DbDeliveryStatus;
  payloadSummary: string;
  attempts: number;
  lastError: string | null;
  createdAt: Date;
  sentAt: Date | null;
}): NotificationDelivery {
  return {
    id: row.id,
    eventType: toApiEvent(row.eventType),
    channel: row.channel,
    status: toApiDeliveryStatus(row.status),
    payloadSummary: row.payloadSummary,
    attempts: row.attempts,
    lastError: row.lastError,
    createdAt: row.createdAt.toISOString(),
    sentAt: row.sentAt?.toISOString() ?? null,
  };
}

function sumTokens(
  rows: Array<{
    totalTokens: number;
    promptTokens: number;
    completionTokens: number;
    inputTokens: number;
    outputTokens: number;
  }>,
): number {
  return rows.reduce((acc, row) => {
    const total =
      row.totalTokens ||
      row.promptTokens + row.completionTokens ||
      row.inputTokens + row.outputTokens;
    return acc + total;
  }, 0);
}

function sumUsd(rows: Array<{ estimatedCostUsd: { toString(): string } | number }>): number {
  const sum = rows.reduce((acc, row) => {
    const value =
      typeof row.estimatedCostUsd === "number"
        ? row.estimatedCostUsd
        : Number(row.estimatedCostUsd.toString());
    return acc + (Number.isFinite(value) ? value : 0);
  }, 0);
  return Math.round(sum * 1_000_000) / 1_000_000;
}

function startOfUtcDayForTz(now: Date, timeZone: string): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  const probe = new Date(`${year}-${month}-${day}T12:00:00.000Z`);
  const localLabel = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(probe);
  const [hh = "12", mm = "00", ss = "00"] = localLabel.split(":");
  const localMs = Number(hh) * 3_600_000 + Number(mm) * 60_000 + Number(ss) * 1_000;
  return new Date(probe.getTime() - localMs);
}
