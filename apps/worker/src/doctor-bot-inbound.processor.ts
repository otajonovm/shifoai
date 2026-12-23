import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Inject } from "@nestjs/common";
import { handleDoctorBotUpdate } from "@shifoai/ai";
import type { PrismaClient } from "@shifoai/db";
import type { Job } from "bullmq";
import { PRISMA } from "./prisma.js";
import { QUEUE_NAMES } from "./queues.js";

export interface DoctorBotInboundJobData {
  update: unknown;
}

@Processor(QUEUE_NAMES.doctorBotInbound, {
  concurrency: 4,
})
export class DoctorBotInboundProcessor extends WorkerHost {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {
    super();
  }

  async process(job: Job<DoctorBotInboundJobData>): Promise<void> {
    await handleDoctorBotUpdate({
      prisma: this.prisma,
      update: job.data.update,
    });
  }
}
