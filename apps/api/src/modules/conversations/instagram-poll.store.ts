import { Redis } from "ioredis";
import {
  INSTAGRAM_POLL_LOCK_TTL_MS,
  MemoryInstagramPollStore,
  type InstagramPollStore,
} from "./instagram-poll.js";

const WATERMARK_PREFIX = "shifo:ig:poll:watermark:";
const LOCK_KEY = "shifo:ig:poll:lock";
const WATERMARK_TTL_SECONDS = 7 * 24 * 60 * 60;

export class RedisInstagramPollStore implements InstagramPollStore {
  private readonly memory = new MemoryInstagramPollStore();
  private redis: Redis | null = null;
  private redisDisabled = false;
  private lockToken: string | null = null;

  async getWatermark(clinicId: string): Promise<Date | null> {
    const fromMemory = await this.memory.getWatermark(clinicId);
    const redis = await this.readyClient();
    if (!redis) return fromMemory;
    try {
      const raw = await redis.get(`${WATERMARK_PREFIX}${clinicId}`);
      if (!raw) return fromMemory;
      const parsed = new Date(raw);
      if (Number.isNaN(parsed.getTime())) return fromMemory;
      await this.memory.setWatermark(clinicId, parsed);
      return parsed;
    } catch {
      this.redisDisabled = true;
      return fromMemory;
    }
  }

  async setWatermark(clinicId: string, at: Date): Promise<void> {
    await this.memory.setWatermark(clinicId, at);
    const redis = await this.readyClient();
    if (!redis) return;
    try {
      await redis.set(
        `${WATERMARK_PREFIX}${clinicId}`,
        at.toISOString(),
        "EX",
        WATERMARK_TTL_SECONDS,
      );
    } catch {
      this.redisDisabled = true;
    }
  }

  async tryLock(): Promise<boolean> {
    const memoryLocked = await this.memory.tryLock();
    if (!memoryLocked) return false;
    const redis = await this.readyClient();
    if (!redis) return true;
    const token = `${process.pid}:${Date.now()}`;
    try {
      const result = await redis.set(LOCK_KEY, token, "PX", INSTAGRAM_POLL_LOCK_TTL_MS, "NX");
      if (result !== "OK") {
        await this.memory.unlock();
        return false;
      }
      this.lockToken = token;
      return true;
    } catch {
      this.redisDisabled = true;
      return true;
    }
  }

  async unlock(): Promise<void> {
    const redis = await this.readyClient();
    const token = this.lockToken;
    this.lockToken = null;
    if (redis && token) {
      try {
        const current = await redis.get(LOCK_KEY);
        if (current === token) await redis.del(LOCK_KEY);
      } catch {
        this.redisDisabled = true;
      }
    }
    await this.memory.unlock();
  }

  async close(): Promise<void> {
    if (!this.redis) return;
    try {
      this.redis.disconnect();
    } catch {
      // Ignore shutdown errors.
    }
    this.redis = null;
  }

  private client(): Redis | null {
    if (this.redisDisabled) return null;
    if (this.redis) return this.redis;
    if (process.env["NODE_ENV"] === "test") {
      this.redisDisabled = true;
      return null;
    }
    const url = process.env["REDIS_URL"]?.trim();
    if (!url) {
      this.redisDisabled = true;
      return null;
    }
    try {
      const redis = new Redis(url, {
        lazyConnect: true,
        connectTimeout: 500,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
      });
      redis.on("error", () => {
        this.redisDisabled = true;
      });
      this.redis = redis;
      return redis;
    } catch {
      this.redisDisabled = true;
      return null;
    }
  }

  private async readyClient(): Promise<Redis | null> {
    const redis = this.client();
    if (!redis) return null;
    try {
      if (redis.status === "wait") await redis.connect();
      return redis;
    } catch {
      this.redisDisabled = true;
      return null;
    }
  }
}
