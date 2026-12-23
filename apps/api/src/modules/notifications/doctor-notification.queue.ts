import { Queue } from "bullmq";
import type { RedisConnection } from "./redis-connection.js";

export const DOCTOR_NOTIFICATIONS_QUEUE = "doctor-notifications";

export interface DoctorNotificationJob {
  deliveryId: string;
  clinicId: string;
  eventType: "NEW_AI_BOOKING" | "HANDOFF_REQUESTED" | "EMERGENCY_103";
  conversationId?: string | null;
  appointmentId?: string | null;
}

let queueSingleton: Queue<DoctorNotificationJob> | null = null;

export function redisConnectionFromEnv(env: NodeJS.ProcessEnv = process.env): RedisConnection {
  const url = env["REDIS_URL"]?.trim();
  if (url) {
    try {
      const parsed = new URL(url);
      const port = parsed.port ? Number(parsed.port) : 6379;
      return {
        host: parsed.hostname || "127.0.0.1",
        port: Number.isInteger(port) && port > 0 ? port : 6379,
        ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
      };
    } catch {
      // fall through to host/port
    }
  }
  const host = env["REDIS_HOST"];
  const portRaw = env["REDIS_PORT"];
  const port = portRaw === undefined || portRaw === "" ? 6379 : Number(portRaw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Invalid Redis port");
  }
  return {
    host: host && host.length > 0 ? host : "127.0.0.1",
    port,
  };
}

export function getDoctorNotificationsQueue(
  env: NodeJS.ProcessEnv = process.env,
): Queue<DoctorNotificationJob> {
  if (!queueSingleton) {
    queueSingleton = new Queue<DoctorNotificationJob>(DOCTOR_NOTIFICATIONS_QUEUE, {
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

export async function closeDoctorNotificationsQueue(): Promise<void> {
  if (queueSingleton) {
    await queueSingleton.close();
    queueSingleton = null;
  }
}

export function jobPriorityForEvent(
  eventType: DoctorNotificationJob["eventType"],
): number {
  if (eventType === "EMERGENCY_103") return 1;
  if (eventType === "HANDOFF_REQUESTED") return 5;
  return 10;
}
