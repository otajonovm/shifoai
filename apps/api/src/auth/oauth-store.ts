import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { Redis } from "ioredis";
import { GOOGLE_OAUTH_TTL_SECONDS } from "./google-oauth.js";

export type GoogleOAuthPurpose = "login" | "link";

export interface GoogleOAuthStateRecord {
  nonce: string;
  codeVerifier: string;
  purpose: GoogleOAuthPurpose;
  userId?: string;
  clinicId?: string;
}

export interface OauthExchangeRecord {
  userId: string;
  clinicId: string;
  amr: "google" | "telegram_login";
}

export interface OauthClinicPendingRecord {
  googleSub: string;
  googleEmail: string;
  userIds: string[];
}

type MemoryEntry = { value: string; expiresAt: number };

@Injectable()
export class OauthStore implements OnModuleDestroy {
  private client: Redis | null = null;
  private readonly memory = new Map<string, MemoryEntry>();

  private memoryGet(key: string): string | null {
    const entry = this.memory.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.memory.delete(key);
      return null;
    }
    return entry.value;
  }

  private memorySet(key: string, value: string, ttlSeconds: number): void {
    this.memory.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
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
        client.on("error", () => undefined);
        this.client = client;
      }
      if (this.client.status !== "ready") {
        await this.client.connect();
      }
      return this.client;
    } catch {
      return null;
    }
  }

  async set(key: string, value: unknown, ttlSeconds = GOOGLE_OAUTH_TTL_SECONDS): Promise<void> {
    const encoded = JSON.stringify(value);
    const client = await this.redis();
    if (client) {
      try {
        await client.set(key, encoded, "EX", ttlSeconds);
        return;
      } catch {
        // Fall through to memory for local tests if Redis drops.
      }
    }
    this.memorySet(key, encoded, ttlSeconds);
  }

  async take<T>(key: string): Promise<T | null> {
    const client = await this.redis();
    let raw: string | null = null;
    if (client) {
      try {
        raw = await client.getdel(key);
      } catch {
        raw = null;
      }
    }
    if (raw === null) {
      raw = this.memoryGet(key);
      this.memory.delete(key);
    }
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async get<T>(key: string): Promise<T | null> {
    const client = await this.redis();
    let raw: string | null = null;
    if (client) {
      try {
        raw = await client.get(key);
      } catch {
        raw = null;
      }
    }
    if (raw === null) {
      raw = this.memoryGet(key);
    }
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      await this.client.quit().catch(() => undefined);
      this.client = null;
    }
  }
}

export function googleStateKey(state: string): string {
  return `auth:google:state:${state}`;
}

export function oauthExchangeKey(code: string): string {
  return `auth:oauth:exchange:${code}`;
}

export function oauthClinicPendingKey(code: string): string {
  return `auth:oauth:clinic:${code}`;
}
