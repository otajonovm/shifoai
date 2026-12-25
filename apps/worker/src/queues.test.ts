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
    "doctor-notifications",
    "doctor-bot-inbound",
    "doctor-digests",
  ]);
  expect(QUEUE_NAMES.channelOutbound).toBe("channel-outbound");
  expect(QUEUE_NAMES.doctorNotifications).toBe("doctor-notifications");
  expect(QUEUE_NAMES.doctorBotInbound).toBe("doctor-bot-inbound");
  expect(QUEUE_NAMES.doctorDigests).toBe("doctor-digests");
});

it("reads a local Redis connection and scopes a clinic", () => {
  expect(redisConnectionFromEnv({})).toEqual({ host: "127.0.0.1", port: 6379 });
  expect(redisConnectionFromEnv({ REDIS_URL: "redis://:secret@redis:6379/0" })).toEqual({
    host: "redis",
    port: 6379,
    password: "secret",
  });
  expect(() => redisConnectionFromEnv({ REDIS_PORT: "0" })).toThrow("Invalid Redis port");
  expect(scopeWorkerClinic("clinic01")).toBe("clinic01");
  expect(outboundCapabilities().voice).toBe(true);
});
