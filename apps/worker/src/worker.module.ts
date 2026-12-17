import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { UnconfiguredLlmAdapter, UnconfiguredSttAdapter } from "@shifoai/ai";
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
    BullModule.registerQueue(...WORKER_QUEUES.map((name) => ({ name }))),
  ],
})
export class WorkerModule {}
