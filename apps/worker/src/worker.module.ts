import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { UnconfiguredLlmAdapter, UnconfiguredSttAdapter } from "@shifoai/ai";
import { createPrismaClient } from "@shifoai/db";
import { ChannelOutboundProcessor } from "./channel-outbound.processor.js";
import { DoctorBotInboundProcessor } from "./doctor-bot-inbound.processor.js";
import { DoctorDigestsProcessor } from "./doctor-digests.processor.js";
import { DoctorNotificationsProcessor } from "./doctor-notifications.processor.js";
import { RecallSmartCalendarProcessor } from "./recall-smart-calendar.processor.js";
import { PRISMA } from "./prisma.js";
import { WORKER_QUEUES } from "./queues.js";
import { redisConnectionFromEnv } from "./redis.js";

export const workerAdapters = {
  llm: new UnconfiguredLlmAdapter(),
  stt: new UnconfiguredSttAdapter(),
};

@Module({
  imports: [
    BullModule.forRoot({
      connection: redisConnectionFromEnv(process.env),
    }),
    BullModule.registerQueue(
      ...WORKER_QUEUES.map((name) => ({
        name,
        defaultJobOptions:
          name === "doctor-notifications" ||
          name === "doctor-bot-inbound" ||
          name === "doctor-digests" ||
          name === "reminders"
            ? {
                attempts: 5,
                backoff: { type: "exponential" as const, delay: 2_000 },
                removeOnComplete: 200,
                removeOnFail: 500,
              }
            : undefined,
      })),
    ),
  ],
  providers: [
    {
      provide: PRISMA,
      useFactory: () => {
        const url = process.env["DATABASE_URL"];
        if (!url) throw new Error("DATABASE_URL is required");
        return createPrismaClient(url);
      },
    },
    DoctorNotificationsProcessor,
    DoctorBotInboundProcessor,
    DoctorDigestsProcessor,
    ChannelOutboundProcessor,
    RecallSmartCalendarProcessor,
  ],
})
export class WorkerModule {}
