import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Inject, Logger } from "@nestjs/common";
import {
  doctorAlertMiniAppTab,
  doctorBotTokenFromEnv,
  doctorMiniAppReplyMarkup,
  formatDoctorAlert,
  sendDoctorTelegramMessage,
  webAppUrlFromEnv,
  type DoctorAlertEvent,
} from "@shifoai/ai";
import { withClinic, type PrismaClient } from "@shifoai/db";
import type { Job } from "bullmq";
import { PRISMA } from "./prisma.js";
import { QUEUE_NAMES } from "./queues.js";

export interface DoctorNotificationJobData {
  deliveryId: string;
  clinicId: string;
  eventType: DoctorAlertEvent;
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
    const { deliveryId, clinicId } = job.data;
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

    const eventType = toApiEvent(row.delivery.eventType);
    const send = await sendDoctorTelegramMessage({
      token: doctorBotTokenFromEnv(),
      chatId: row.clinic.doctorTelegramChatId,
      text,
      replyMarkup: doctorMiniAppReplyMarkup(
        webAppUrlFromEnv(),
        doctorAlertMiniAppTab(eventType),
      ),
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
          recipientId: row.clinic.doctorTelegramChatId,
        },
      }),
    );

    if (send.status === "failed") {
      throw new Error(send.reason);
    }
  }
}
