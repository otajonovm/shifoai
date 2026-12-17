export interface RedisConnection {
  host: string;
  port: number;
}

export function redisConnectionFromEnv(env: NodeJS.ProcessEnv): RedisConnection {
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
