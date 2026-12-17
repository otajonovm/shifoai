import { expect, it } from "vitest";
import { QUEUE_NAMES, WORKER_QUEUES } from "./queues.js";
import { redisConnectionFromEnv } from "./redis.js";
import { outboundCapabilities, scopeWorkerClinic } from "./scope.js";

it("registers the foundation queues", () => {
  expect(WORKER_QUEUES).toEqual([
    "ai",
    "channel-outbound",
    "reminders",
    "imports",
    "stt",
  ]);
  expect(QUEUE_NAMES.channelOutbound).toBe("channel-outbound");
});

it("reads a local Redis connection and scopes a clinic", () => {
  expect(redisConnectionFromEnv({})).toEqual({ host: "127.0.0.1", port: 6379 });
  expect(() => redisConnectionFromEnv({ REDIS_PORT: "0" })).toThrow("Invalid Redis port");
  expect(scopeWorkerClinic("clinic01")).toBe("clinic01");
  expect(outboundCapabilities().voice).toBe(true);
});
