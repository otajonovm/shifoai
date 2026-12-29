import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Inject, Logger } from "@nestjs/common";
import type { PrismaClient } from "@shifoai/db";
import { withClinic } from "@shifoai/db";
import type { Job } from "bullmq";
import { sendClinicInstagramText, type InstagramOutboundJob } from "./instagram-outbound.js";
import { createTelegramBusinessAdapterFromEnv } from "@shifoai/channels";
import { PRISMA } from "./prisma.js";
import { QUEUE_NAMES } from "./queues.js";

function channelsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

@Processor(QUEUE_NAMES.channelOutbound, {
  concurrency: 4,
})
export class ChannelOutboundProcessor extends WorkerHost {
  private readonly logger = new Logger(ChannelOutboundProcessor.name);

  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {
    super();
  }

  async process(job: Job<InstagramOutboundJob & {
    channel?: string;
    recipientId?: string;
    text?: string;
    businessConnectionId?: string;
    offerId?: string;
    recallTaskId?: string;
  }>): Promise<void> {
    if (job.data.channel === "telegram") {
      if (!job.data.recipientId || !job.data.text) throw new Error("Telegram outbound payload incomplete");
      if (job.data.offerId) {
        const allowed = await this.offerStillDeliverable(job.data.clinicId, job.data.offerId);
        if (!allowed) return;
      }
      if (job.data.recallTaskId) {
        const allowed = await this.recallStillDeliverable(job.data.clinicId, job.data.recallTaskId);
        if (!allowed) return;
      }
      const adapter = createTelegramBusinessAdapterFromEnv();
      let result: { externalMessageId: string };
      try {
        result = await adapter.sendText({
          chatId: job.data.recipientId,
          text: job.data.text,
          businessConnectionId: job.data.businessConnectionId,
        });
      } catch (error) {
        const attempts = job.opts.attempts ?? 1;
        if (job.data.recallTaskId && job.attemptsMade + 1 >= attempts) {
          await withClinic(this.prisma, job.data.clinicId, async (tx) => {
            await tx.recallTask.updateMany({
              where: { id: job.data.recallTaskId, clinicId: job.data.clinicId, deliveryStatus: "sending" },
              data: {
                status: "failed",
                deliveryStatus: "failed",
                deliveryError: "telegram_provider_error",
                nextRetryAt: new Date(Date.now() + 15 * 60_000),
              },
            });
          });
        }
        throw error;
      }
      if (job.data.offerId) {
        await withClinic(this.prisma, job.data.clinicId, async (tx) => {
          const offer = await tx.slotOffer.findFirst({
            where: { id: job.data.offerId, clinicId: job.data.clinicId, status: "offered" },
            select: { patientId: true },
          });
          if (!offer) return;
          await tx.bookingLog.create({
            data: {
              clinicId: job.data.clinicId,
              patientId: offer.patientId,
              offerId: job.data.offerId,
              eventType: "slot.offer.delivery.sent",
              details: { externalMessageId: result.externalMessageId },
            },
          });
        });
      }
      if (job.data.recallTaskId) {
        await withClinic(this.prisma, job.data.clinicId, async (tx) => {
          const task = await tx.recallTask.findFirst({
            where: { id: job.data.recallTaskId, clinicId: job.data.clinicId },
            select: { id: true, patientId: true },
          });
          if (!task) return;
          await tx.recallTask.update({
            where: { id: task.id },
            data: {
              status: "sent",
              attemptCount: { increment: 1 },
              lastContactedAt: new Date(),
              deliveryStatus: "sent",
              externalMessageId: result.externalMessageId,
              deliveryError: null,
              nextRetryAt: null,
            },
          });
          await tx.recallLog.create({
            data: {
              clinicId: job.data.clinicId,
              taskId: task.id,
              patientId: task.patientId,
              eventType: "recall.send",
              channel: "telegram",
              status: "sent",
              details: { externalMessageId: result.externalMessageId },
            },
          });
        });
      }
      return;
    }
    if (job.data.channel && job.data.channel !== "instagram") return;
    try {
      await sendClinicInstagramText(this.prisma, job.data);
    } catch {
      this.logger.warn("Instagram outbound send failed");
      throw new Error("instagram_outbound_failed");
    }
  }

  private async offerStillDeliverable(clinicId: string, offerId: string): Promise<boolean> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const offer = await tx.slotOffer.findFirst({
        where: { id: offerId, clinicId },
        select: { status: true, expiresAt: true, patientId: true, channel: true },
      });
      if (!offer || offer.status !== "offered" || offer.expiresAt.getTime() <= Date.now()) return false;
      const preference = await tx.patientContactPreference.findUnique({ where: { patientId: offer.patientId } });
      return Boolean(
        preference &&
          preference.consentSmartFill === true &&
          !preference.optedOutAt &&
          channelsOf(preference.allowedChannels).includes(offer.channel),
      );
    });
  }

  private async recallStillDeliverable(clinicId: string, taskId: string): Promise<boolean> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const task = await tx.recallTask.findFirst({
        where: { id: taskId, clinicId },
        select: { status: true, deliveryStatus: true, patientId: true },
      });
      if (!task || task.deliveryStatus !== "sending") return false;
      const preference = await tx.patientContactPreference.findUnique({ where: { patientId: task.patientId } });
      return Boolean(
        preference &&
          preference.consentRecall === true &&
          !preference.optedOutAt &&
          channelsOf(preference.allowedChannels).includes("telegram"),
      );
    });
  }
}
