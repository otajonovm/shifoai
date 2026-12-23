import { Redis } from "ioredis";
import { DOCTOR_BOT_UPDATE_DEDUPE_TTL_SECONDS } from "@shifoai/ai";
import { redisConnectionFromEnv } from "../notifications/doctor-notification.queue.js";

const memory = new Map<string, number>();

function memoryClaim(key: string, ttlMs: number): boolean {
  const now = Date.now();
  for (const [existing, expires] of memory) {
    if (expires <= now) memory.delete(existing);
  }
  if (memory.has(key)) return false;
  memory.set(key, now + ttlMs);
  return true;
}

export async function claimDoctorBotUpdate(updateId: number): Promise<boolean> {
  const key = `doctor-bot:update:${updateId}`;
  const ttlMs = DOCTOR_BOT_UPDATE_DEDUPE_TTL_SECONDS * 1000;
  try {
    const redis = new Redis({
      ...redisConnectionFromEnv(),
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      lazyConnect: true,
    });
    try {
      await redis.connect();
      const result = await redis.set(key, "1", "EX", DOCTOR_BOT_UPDATE_DEDUPE_TTL_SECONDS, "NX");
      return result === "OK";
    } finally {
      redis.disconnect();
    }
  } catch {
    return memoryClaim(key, ttlMs);
  }
}

export function resetDoctorBotUpdateMemory(): void {
  memory.clear();
}
