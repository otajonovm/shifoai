import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Inject, Logger } from "@nestjs/common";
import type { PrismaClient } from "@shifoai/db";
import type { Job } from "bullmq";
import { sendClinicInstagramText, type InstagramOutboundJob } from "./instagram-outbound.js";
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

  async process(job: Job<InstagramOutboundJob & { channel?: string }>): Promise<void> {
    if (job.data.channel && job.data.channel !== "instagram") {
      return;
    }
    try {
      await sendClinicInstagramText(this.prisma, job.data);
    } catch {
      this.logger.warn("Instagram outbound send failed");
      throw new Error("instagram_outbound_failed");
    }
  }
}
