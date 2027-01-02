import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Inject, Logger } from "@nestjs/common";
import {
  doctorAlertKeyboard,
  doctorBotTokenFromEnv,
  formatDoctorAlert,
  sendDoctorTelegramMessage,
  webAppUrlFromEnv,
  type DoctorAlertEvent,
} from "@shifoai/ai";
import { isFeatureEnabled, withClinic, type ClinicTransaction, type PrismaClient } from "@shifoai/db";
import { featureTariffDefault, type ClinicPlan } from "@shifoai/schemas";
import type { Job } from "bullmq";
import { PRISMA } from "./prisma.js";
import { QUEUE_NAMES } from "./queues.js";

export interface DoctorNotificationJobData {
  deliveryId: string;
  clinicId: string;
  eventType: DoctorAlertEvent;
  conversationId?: string | null;
  appointmentId?: string | null;
}

function toApiEvent(
  event: "new_ai_booking" | "handoff_requested" | "emergency_103",
): DoctorAlertEvent {
  if (event === "new_ai_booking") return "NEW_AI_BOOKING";
  if (event === "handoff_requested") return "HANDOFF_REQUESTED";
  return "EMERGENCY_103";
}

@Processor(QUEUE_NAMES.doctorNotifications, {
  concurrency: 4,
})
export class DoctorNotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(DoctorNotificationsProcessor.name);

  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {
    super();
  }

  async process(job: Job<DoctorNotificationJobData>): Promise<void> {
    const { deliveryId, clinicId, conversationId, appointmentId, eventType } = job.data;
    const doctorBotOn = await isFeatureEnabled(this.prisma, clinicId, "doctor_bot", (plan) =>
      featureTariffDefault("doctor_bot", plan as ClinicPlan),
    );
    if (!doctorBotOn) {
      this.logger.log(JSON.stringify({ event: "doctor_bot_feature_disabled", clinicId }));
      return;
    }
    const row = await withClinic(this.prisma, clinicId, async (tx) => {
      const delivery = await tx.notificationDelivery.findFirst({
        where: { id: deliveryId, clinicId },
      });
      if (!delivery) return null;
      const clinic = await tx.clinic.findFirstOrThrow({ where: { id: clinicId } });
      return { delivery, clinic };
    });

    if (!row) {
      this.logger.warn(`Delivery ${deliveryId} not found for clinic ${clinicId}`);
      return;
    }

    const text = formatDoctorAlert({
      eventType: toApiEvent(row.delivery.eventType),
      clinicName: row.clinic.name,
      detail: row.delivery.payloadSummary,
    });

    const chatId = await withClinic(this.prisma, clinicId, (tx) =>
      resolveDoctorRecipientChatId(tx, clinicId, row.clinic.doctorTelegramChatId),
    );
    const send = await sendDoctorTelegramMessage({
      token: doctorBotTokenFromEnv(),
      chatId,
      text,
      replyMarkup: doctorAlertKeyboard({
        webAppUrl: webAppUrlFromEnv(),
        eventType,
        conversationId,
        appointmentId,
      }),
    });

    const status =
      send.status === "sent" ? "sent" : send.status === "skipped" ? "skipped" : "failed";

    await withClinic(this.prisma, clinicId, (tx) =>
      tx.notificationDelivery.update({
        where: { id: deliveryId },
        data: {
          status,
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
  }
}

async function resolveDoctorRecipientChatId(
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
