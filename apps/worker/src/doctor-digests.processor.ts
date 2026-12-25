import { InjectQueue, Processor, WorkerHost } from "@nestjs/bullmq";
import { Inject, Logger, type OnModuleInit } from "@nestjs/common";
import { doctorBotTokenFromEnv } from "@shifoai/ai";
import type { PrismaClient } from "@shifoai/db";
import type { Job, Queue } from "bullmq";
import { runDueDigests, type DigestTarget } from "./doctor-digests.js";
import { PRISMA } from "./prisma.js";
import { QUEUE_NAMES } from "./queues.js";

@Processor(QUEUE_NAMES.doctorDigests, { concurrency: 1 })
export class DoctorDigestsProcessor extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(DoctorDigestsProcessor.name);

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @InjectQueue(QUEUE_NAMES.doctorDigests) private readonly queue: Queue,
  ) {
    super();
  }

  async onModuleInit(): Promise<void> {
    await this.queue.upsertJobScheduler(
      "doctor-digest-tick",
      { every: 60_000 },
      {
        name: "tick",
        data: {},
        opts: {
          removeOnComplete: 20,
          removeOnFail: 50,
        },
      },
    );
  }

  async process(_job: Job): Promise<void> {
    const targets = await this.prisma.$queryRaw<DigestTarget[]>`
      SELECT * FROM list_doctor_digest_targets()
    `;
    const result = await runDueDigests({
      prisma: this.prisma,
      token: doctorBotTokenFromEnv(),
      targets,
    });
    if (result.sent || result.failed) {
      this.logger.log(
        `Digests sent=${result.sent} failed=${result.failed} duplicate=${result.duplicate} skipped=${result.skipped}`,
      );
    }
  }
}
