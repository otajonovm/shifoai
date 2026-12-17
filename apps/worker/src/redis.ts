export interface RedisConnection {
  host: string;
  port: number;
  password?: string;
}

export function redisConnectionFromEnv(env: NodeJS.ProcessEnv): RedisConnection {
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
      // fall through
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
