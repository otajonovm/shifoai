import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { Redis } from "ioredis";
import { createHash } from "node:crypto";

const MAX_ATTEMPTS = 5;
const WINDOW_SECONDS = 15 * 60;

@Injectable()
export class LoginLockoutService implements OnModuleDestroy {
  private client: Redis | null = null;
  private unavailable = false;

  private key(identifier: string): string {
    const digest = createHash("sha256").update(identifier.trim().toLowerCase()).digest("hex");
    return `auth:lockout:${digest}`;
  }

  private async redis(): Promise<Redis | null> {
    if (this.unavailable) {
      return null;
    }
    if (this.client) {
      return this.client;
    }
    const host = process.env["REDIS_HOST"] ?? "127.0.0.1";
    const port = Number(process.env["REDIS_PORT"] ?? "6379");
    try {
      const client = new Redis({
        host,
        port,
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
      });
      client.on("error", () => {
        this.unavailable = true;
      });
      await client.connect();
      this.client = client;
      return client;
    } catch {
      this.unavailable = true;
      return null;
    }
  }

  async isLocked(identifier: string): Promise<boolean> {
    const client = await this.redis();
    if (!client) {
      return false;
    }
    try {
      const value = await client.get(this.key(identifier));
      return Number(value ?? "0") >= MAX_ATTEMPTS;
    } catch {
      this.unavailable = true;
      return false;
    }
  }

  async registerFailure(identifier: string): Promise<void> {
    const client = await this.redis();
    if (!client) {
      return;
    }
    try {
      const key = this.key(identifier);
      const count = await client.incr(key);
      if (count === 1) {
        await client.expire(key, WINDOW_SECONDS);
      }
    } catch {
      this.unavailable = true;
    }
  }

  async clear(identifier: string): Promise<void> {
    const client = await this.redis();
    if (!client) {
      return;
    }
    try {
      await client.del(this.key(identifier));
    } catch {
      this.unavailable = true;
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      await this.client.quit().catch(() => undefined);
      this.client = null;
    }
  }
}
