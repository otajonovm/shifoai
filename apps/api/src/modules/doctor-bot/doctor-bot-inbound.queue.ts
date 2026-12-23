import { Queue } from "bullmq";
import { redisConnectionFromEnv } from "../notifications/doctor-notification.queue.js";

export const DOCTOR_BOT_INBOUND_QUEUE = "doctor-bot-inbound";

export interface DoctorBotInboundJob {
  update: unknown;
}

let queueSingleton: Queue<DoctorBotInboundJob> | null = null;

export function getDoctorBotInboundQueue(
  env: NodeJS.ProcessEnv = process.env,
): Queue<DoctorBotInboundJob> {
  if (!queueSingleton) {
    queueSingleton = new Queue<DoctorBotInboundJob>(DOCTOR_BOT_INBOUND_QUEUE, {
      connection: redisConnectionFromEnv(env),
      defaultJobOptions: {
        attempts: 5,
        backoff: { type: "exponential", delay: 2_000 },
        removeOnComplete: 200,
        removeOnFail: 500,
      },
    });
  }
  return queueSingleton;
}

export async function closeDoctorBotInboundQueue(): Promise<void> {
  if (queueSingleton) {
    await queueSingleton.close();
    queueSingleton = null;
  }
}
