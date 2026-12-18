import { Redis } from "ioredis";

const TOKEN_PREFIX = "shifo:tg:connect:";
const USER_PREFIX = "shifo:tg:user:";
const CONNECTION_PREFIX = "shifo:tg:bc:";
const CACHE_TTL_SECONDS = 30 * 24 * 60 * 60;

export interface TelegramLookupDb {
  $queryRaw<T>(query: TemplateStringsArray, ...values: unknown[]): Promise<T>;
}

/**
 * Maps a one-time connect token, Telegram user id, or business connection id to a clinic.
 * Memory covers this process. Redis (when REDIS_URL is set) and SECURITY DEFINER lookups
 * cover other processes. The app role never scans tenant tables outside withClinic().
 */
export class TelegramConnectIndex {
  private readonly tokens = new Map<string, { clinicId: string; expiresAt: number }>();
  private readonly users = new Map<string, string>();
  private readonly connections = new Map<string, string>();
  private redis: Redis | null = null;
  private redisDisabled = false;

  constructor(private readonly db: TelegramLookupDb) {}

  async rememberToken(tokenHash: string, clinicId: string, expiresAt: Date): Promise<void> {
    this.tokens.set(tokenHash, { clinicId, expiresAt: expiresAt.getTime() });
    const ttl = Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / 1000));
    await this.redisSet(`${TOKEN_PREFIX}${tokenHash}`, clinicId, ttl);
  }

  async forgetToken(tokenHash: string): Promise<void> {
    this.tokens.delete(tokenHash);
    await this.redisDel(`${TOKEN_PREFIX}${tokenHash}`);
  }

  async rememberUser(telegramUserId: string, clinicId: string): Promise<void> {
    if (!telegramUserId) return;
    this.users.set(telegramUserId, clinicId);
    await this.redisSet(`${USER_PREFIX}${telegramUserId}`, clinicId, CACHE_TTL_SECONDS);
  }

  async rememberConnection(businessConnectionId: string, clinicId: string): Promise<void> {
    if (!businessConnectionId) return;
    this.connections.set(businessConnectionId, clinicId);
    await this.redisSet(`${CONNECTION_PREFIX}${businessConnectionId}`, clinicId, CACHE_TTL_SECONDS);
  }

  async clinicIdForToken(tokenHash: string): Promise<string | null> {
    const cached = this.tokens.get(tokenHash);
    if (cached) {
      if (cached.expiresAt > Date.now()) return cached.clinicId;
      this.tokens.delete(tokenHash);
    }
    const fromRedis = await this.redisGet(`${TOKEN_PREFIX}${tokenHash}`);
    if (fromRedis) return fromRedis;
    return this.lookup(this.db.$queryRaw`
      SELECT clinic_id FROM telegram_lookup_connect_token(${tokenHash})
    `);
  }

  async clinicIdForUser(telegramUserId: string): Promise<string | null> {
    const cached = this.users.get(telegramUserId);
    if (cached) return cached;
    const fromRedis = await this.redisGet(`${USER_PREFIX}${telegramUserId}`);
    if (fromRedis) return fromRedis;
    return this.lookup(this.db.$queryRaw`
      SELECT clinic_id FROM telegram_lookup_telegram_user(${telegramUserId})
    `);
  }

  async clinicIdForBusinessConnection(businessConnectionId: string): Promise<string | null> {
    const cached = this.connections.get(businessConnectionId);
    if (cached) return cached;
    const fromRedis = await this.redisGet(`${CONNECTION_PREFIX}${businessConnectionId}`);
    if (fromRedis) return fromRedis;
    return this.lookup(this.db.$queryRaw`
      SELECT clinic_id FROM telegram_lookup_business_connection(${businessConnectionId})
    `);
  }

  async clinicIdForSlug(slug: string): Promise<string | null> {
    const normalized = slug.trim().toLowerCase();
    if (!normalized) return null;
    return this.lookup(this.db.$queryRaw`
      SELECT clinic_id FROM telegram_lookup_clinic_slug(${normalized})
    `);
  }

  private async lookup(query: Promise<Array<{ clinic_id: string }>>): Promise<string | null> {
    try {
      const rows = await query;
      const clinicId = rows[0]?.clinic_id;
      return clinicId && clinicId.length > 0 ? clinicId : null;
    } catch {
      return null;
    }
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

  private async redisGet(key: string): Promise<string | null> {
    const redis = this.client();
    if (!redis) return null;
    try {
      return await redis.get(key);
    } catch {
      this.redisDisabled = true;
      return null;
    }
  }

  private async redisSet(key: string, value: string, ttlSeconds: number): Promise<void> {
    const redis = this.client();
    if (!redis) return;
    try {
      await redis.set(key, value, "EX", ttlSeconds);
    } catch {
      this.redisDisabled = true;
    }
  }

  private async redisDel(key: string): Promise<void> {
    const redis = this.client();
    if (!redis) return;
    try {
      await redis.del(key);
    } catch {
      this.redisDisabled = true;
    }
  }
}
