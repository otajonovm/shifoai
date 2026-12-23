import { createHmac } from "node:crypto";
import { Logger } from "@nestjs/common";
import { expect, it, vi } from "vitest";
import type { ConversationsService } from "../modules/conversations/conversations.service.js";
import { WebhooksController } from "./webhooks.controller.js";

function mockRes() {
  const result = { statusCode: 0, body: "", type: "" };
  const res = {
    status(code: number) {
      result.statusCode = code;
      return res;
    },
    type(value: string) {
      result.type = value;
      return res;
    },
    send(body: string) {
      result.body = body;
      return res;
    },
  };
  return { res, result };
}

it("returns the Meta challenge for a valid Instagram verify token", () => {
  vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN", "verify-me");
  const controller = new WebhooksController({} as ConversationsService, {} as never);
  const { res, result } = mockRes();
  controller.instagramChallenge("subscribe", "verify-me", "9988", res as never);
  expect(result).toEqual({ statusCode: 200, body: "9988", type: "text/plain" });
  vi.unstubAllEnvs();
});

it("rejects an Instagram webhook challenge with the wrong token", () => {
  vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN", "verify-me");
  const controller = new WebhooksController({} as ConversationsService, {} as never);
  const { res, result } = mockRes();
  controller.instagramChallenge("subscribe", "nope", "9988", res as never);
  expect(result.statusCode).toBe(403);
  vi.unstubAllEnvs();
});

it("rejects an Instagram webhook POST with a bad signature", async () => {
  vi.stubEnv("META_APP_SECRET", "app-secret");
  const handle = vi.fn();
  const controller = new WebhooksController({
    handleInstagramWebhook: handle,
  } as unknown as ConversationsService, {} as never);
  const { res, result } = mockRes();
  await controller.instagram(
    "sha256=deadbeef",
    { rawBody: Buffer.from("{}"), body: {} } as never,
    {},
    res as never,
  );
  expect(result.statusCode).toBe(401);
  expect(handle).not.toHaveBeenCalled();
  vi.unstubAllEnvs();
});

it("acks a signed Instagram webhook and processes the body", async () => {
  vi.stubEnv("META_APP_SECRET", "app-secret");
  const body = { object: "instagram", entry: [] };
  const raw = Buffer.from(JSON.stringify(body));
  const signature = `sha256=${createHmac("sha256", "app-secret").update(raw).digest("hex")}`;
  const handle = vi.fn(async () => ({ accepted: true as const }));
  const controller = new WebhooksController({
    handleInstagramWebhook: handle,
  } as unknown as ConversationsService, {} as never);
  const { res, result } = mockRes();
  await controller.instagram(signature, { rawBody: raw, body } as never, body, res as never);
  expect(result.statusCode).toBe(200);
  expect(result.body).toBe("EVENT_RECEIVED");
  expect(handle).toHaveBeenCalledWith(body);
  vi.unstubAllEnvs();
});

it("acks a signed Unified Login Instagram webhook and processes the body", async () => {
  vi.stubEnv("META_APP_SECRET", "app-secret");
  const body = {
    object: "instagram",
    entry: [
      {
        id: "ig-account-1",
        messaging: [
          {
            sender: { id: "patient_1" },
            recipient: { id: "ig-account-1" },
            timestamp: 1,
            message: { mid: "mid_in", text: "Salom" },
          },
        ],
      },
    ],
  };
  const raw = Buffer.from(JSON.stringify(body));
  const signature = `sha256=${createHmac("sha256", "app-secret").update(raw).digest("hex")}`;
  const handle = vi.fn(async () => ({ accepted: true as const }));
  const controller = new WebhooksController({
    handleInstagramWebhook: handle,
  } as unknown as ConversationsService, {} as never);
  const { res, result } = mockRes();
  await controller.instagram(signature, { rawBody: raw, body } as never, body, res as never);
  expect(result.statusCode).toBe(200);
  expect(handle).toHaveBeenCalledWith(body);
  vi.unstubAllEnvs();
});

it("logs Instagram webhook handler failures without the payload", async () => {
  vi.stubEnv("META_APP_SECRET", "app-secret");
  const body = {
    object: "instagram",
    entry: [
      {
        id: "ig-account-1",
        messaging: [
          {
            sender: { id: "patient_1" },
            recipient: { id: "ig-account-1" },
            timestamp: 1,
            message: { mid: "mid_in", text: "Salom maxfiy xabar" },
          },
        ],
      },
    ],
  };
  const raw = Buffer.from(JSON.stringify(body));
  const signature = `sha256=${createHmac("sha256", "app-secret").update(raw).digest("hex")}`;
  const handle = vi.fn(async () => {
    throw new Error("instagram handler failed");
  });
  const errorSpy = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
  const controller = new WebhooksController({
    handleInstagramWebhook: handle,
  } as unknown as ConversationsService, {} as never);
  const { res, result } = mockRes();
  await controller.instagram(signature, { rawBody: raw, body } as never, body, res as never);
  expect(result.statusCode).toBe(200);
  await vi.waitFor(() => {
    expect(errorSpy).toHaveBeenCalled();
  });
  const logged = JSON.stringify(errorSpy.mock.calls);
  expect(logged).toContain("instagram_webhook_handler_failed");
  expect(logged).toContain("instagram handler failed");
  expect(logged).not.toContain("Salom maxfiy xabar");
  expect(logged).not.toContain("patient_1");
  errorSpy.mockRestore();
  vi.unstubAllEnvs();
});
