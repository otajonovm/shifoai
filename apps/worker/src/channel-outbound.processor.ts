import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Inject, Logger } from "@nestjs/common";
import type { PrismaClient } from "@shifoai/db";
import { withClinic } from "@shifoai/db";
import type { Job } from "bullmq";
import { sendClinicInstagramText, type InstagramOutboundJob } from "./instagram-outbound.js";
import { createTelegramBusinessAdapterFromEnv } from "@shifoai/channels";
import { PRISMA } from "./prisma.js";
import { QUEUE_NAMES } from "./queues.js";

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
  }>): Promise<void> {
    if (job.data.channel === "telegram") {
      if (!job.data.recipientId || !job.data.text) throw new Error("Telegram outbound payload incomplete");
      const adapter = createTelegramBusinessAdapterFromEnv();
      const result = await adapter.sendText({
        chatId: job.data.recipientId,
        text: job.data.text,
        businessConnectionId: job.data.businessConnectionId,
      });
      if (job.data.offerId) {
        await withClinic(this.prisma, job.data.clinicId, async (tx) => {
          const offer = await tx.slotOffer.findFirst({
            where: { id: job.data.offerId, clinicId: job.data.clinicId },
            select: { patientId: true },
          });
          if (!offer) return;
          await tx.slotOffer.updateMany({
            where: { id: job.data.offerId, clinicId: job.data.clinicId },
            data: { channel: "telegram" },
          });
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
}
