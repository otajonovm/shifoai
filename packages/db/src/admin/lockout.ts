import { createHash } from "node:crypto";
import { Redis } from "ioredis";

function digest(value: string): string {
  return createHash("sha256").update(value.trim().toLowerCase()).digest("hex");
}

export function lockoutKey(identifier: string): string {
  return `auth:lockout:${digest(identifier)}`;
}

/** Clear Redis login lockout for an email/phone identifier (API LoginLockoutService). */
export async function clearLoginLockout(identifier: string): Promise<boolean> {
  const host = process.env["REDIS_HOST"] ?? "127.0.0.1";
  const port = Number(process.env["REDIS_PORT"] ?? "6379");
  const url = process.env["REDIS_URL"];
  const client = url
    ? new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: false })
    : new Redis({
        host,
        port,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        lazyConnect: true,
      });

  try {
    if (!url) {
      await client.connect();
    }
    const removed = await client.del(lockoutKey(identifier));
    return removed > 0;
  } finally {
    await client.quit().catch(() => undefined);
  }
}
