import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { Redis } from "ioredis";
import { createHash } from "node:crypto";

const MAX_ATTEMPTS = 5;
const WINDOW_SECONDS = 15 * 60;
const IP_MAX_ATTEMPTS = 30;

type MemoryEntry = { count: number; expiresAt: number };

@Injectable()
export class LoginLockoutService implements OnModuleDestroy {
  private client: Redis | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly memory = new Map<string, MemoryEntry>();

  private digest(value: string): string {
    return createHash("sha256").update(value.trim().toLowerCase()).digest("hex");
  }

  private key(identifier: string): string {
    return `auth:lockout:${this.digest(identifier)}`;
  }

  private ipKey(ip: string): string {
    return `auth:lockout:ip:${this.digest(ip)}`;
  }

  private memoryGet(key: string): number {
    const entry = this.memory.get(key);
    if (!entry) {
      return 0;
    }
    if (entry.expiresAt <= Date.now()) {
      this.memory.delete(key);
      return 0;
    }
    return entry.count;
  }

  private memoryIncr(key: string): number {
    const current = this.memoryGet(key);
    const next = current + 1;
    this.memory.set(key, {
      count: next,
      expiresAt: Date.now() + WINDOW_SECONDS * 1000,
    });
    return next;
  }

  private memoryClear(key: string): void {
    this.memory.delete(key);
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) {
      return;
    }
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.client) {
        void this.client.connect().catch(() => {
          this.scheduleReconnect();
        });
      } else {
        void this.redis();
      }
    }, 5_000);
  }

  private async redis(): Promise<Redis | null> {
    if (this.client?.status === "ready") {
      return this.client;
    }
    const host = process.env["REDIS_HOST"] ?? "127.0.0.1";
    const port = Number(process.env["REDIS_PORT"] ?? "6379");
    try {
      if (!this.client) {
        const client = new Redis({
          host,
          port,
          lazyConnect: true,
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
          retryStrategy: () => null,
        });
        client.on("error", () => {
          this.scheduleReconnect();
        });
        client.on("end", () => {
          this.scheduleReconnect();
        });
        this.client = client;
      }
      if (this.client.status !== "ready") {
        await this.client.connect();
      }
      return this.client;
    } catch {
      this.scheduleReconnect();
      return null;
    }
  }

  private async isLockedKey(key: string, max: number): Promise<boolean> {
    const client = await this.redis();
    if (!client) {
      return this.memoryGet(key) >= max;
    }
    try {
      const value = await client.get(key);
      return Number(value ?? "0") >= max;
    } catch {
      this.scheduleReconnect();
      return this.memoryGet(key) >= max;
    }
  }

  async isLocked(identifier: string, ip?: string): Promise<boolean> {
    if (await this.isLockedKey(this.key(identifier), MAX_ATTEMPTS)) {
      return true;
    }
    if (ip && (await this.isLockedKey(this.ipKey(ip), IP_MAX_ATTEMPTS))) {
      return true;
    }
    return false;
  }

  private async registerFailureKey(key: string): Promise<void> {
    const client = await this.redis();
    if (!client) {
      this.memoryIncr(key);
      return;
    }
    try {
      const count = await client.incr(key);
      if (count === 1) {
        await client.expire(key, WINDOW_SECONDS);
      }
      this.memoryIncr(key);
    } catch {
      this.scheduleReconnect();
      this.memoryIncr(key);
    }
  }

  async registerFailure(identifier: string, ip?: string): Promise<void> {
    await this.registerFailureKey(this.key(identifier));
    if (ip) {
      await this.registerFailureKey(this.ipKey(ip));
    }
  }

  async assertRateLimit(bucket: string, ip?: string): Promise<void> {
    if (await this.isLocked(bucket, ip)) {
      throw new Error("rate_limited");
    }
    await this.registerFailure(bucket, ip);
  }

  async clear(identifier: string): Promise<void> {
    const key = this.key(identifier);
    this.memoryClear(key);
    const client = await this.redis();
    if (!client) {
      return;
    }
    try {
      await client.del(key);
    } catch {
      this.scheduleReconnect();
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.client) {
      await this.client.quit().catch(() => undefined);
      this.client = null;
    }
  }
}
