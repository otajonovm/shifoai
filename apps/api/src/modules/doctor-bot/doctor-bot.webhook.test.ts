import { UnauthorizedException } from "@nestjs/common";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hashTelegramLinkToken, parseDoctorBotCallback } from "@shifoai/ai";
import { DoctorBotService } from "./doctor-bot.service.js";
import { resetDoctorBotUpdateMemory } from "./doctor-bot-dedupe.js";
import { closeDoctorBotInboundQueue } from "./doctor-bot-inbound.queue.js";

afterEach(async () => {
  resetDoctorBotUpdateMemory();
  await closeDoctorBotInboundQueue().catch(() => undefined);
  delete process.env["DOCTOR_BOT_WEBHOOK_SECRET"];
  delete process.env["REDIS_URL"];
  delete process.env["REDIS_HOST"];
});

describe("doctor bot webhook", () => {
  it("rejects a mismatched secret with timing-safe comparison", () => {
    process.env["DOCTOR_BOT_WEBHOOK_SECRET"] = "expected-secret";
    const service = new DoctorBotService({} as never);
    expect(service.verifyWebhookSecret("expected-secret")).toBe(true);
    expect(service.verifyWebhookSecret("wrong-secret!!")).toBe(false);
  });

  it("rejects the webhook when the doctor bot secret is unset", () => {
    delete process.env["DOCTOR_BOT_WEBHOOK_SECRET"];
    const service = new DoctorBotService({} as never);
    expect(service.verifyWebhookSecret("anything")).toBe(false);
    expect(service.verifyWebhookSecret(undefined)).toBe(false);
  });

  it("hashes /start link tokens before consume", () => {
    const raw = "link_abcdefghijklmnopqrstuvwxyz123456";
    expect(hashTelegramLinkToken(raw)).toHaveLength(64);
    expect(hashTelegramLinkToken(raw)).not.toContain(raw);
  });

  it("parses callback_data without patient identifiers", () => {
    expect(parseDoctorBotCallback("v1:att:clxxxxxxxxappointment01:noshow")).toEqual({
      kind: "appointment",
      appointmentId: "clxxxxxxxxappointment01",
      action: "noshow",
    });
  });

  it("deduplicates update_id and processes inline when the queue is down", async () => {
    delete process.env["REDIS_URL"];
    process.env["REDIS_HOST"] = "127.0.0.1";
    process.env["REDIS_PORT"] = "1";
    const prisma = {
      $queryRaw: vi.fn(async () => []),
    };
    const service = new DoctorBotService(prisma as never);
    const update = {
      update_id: 4242,
      message: {
        message_id: 1,
        text: "/start",
        chat: { id: 99 },
        from: { id: 99 },
      },
    };
    await expect(service.acceptWebhook(update)).resolves.toEqual({ ok: true });
    await expect(service.acceptWebhook(update)).resolves.toEqual({ ok: true });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  }, 10_000);
});

describe("webhook controller secret", () => {
  it("throws 401 when the doctor bot secret does not match", async () => {
    const { WebhooksController } = await import("../../webhooks/webhooks.controller.js");
    const controller = new WebhooksController(
      {
        verifyTelegramSecret: () => true,
        handleTelegramWebhook: async () => ({ accepted: true as const }),
      } as never,
      {
        verifyWebhookSecret: () => false,
        acceptWebhook: async () => ({ ok: true as const }),
      } as never,
    );
    await expect(controller.doctorTelegram("nope", { update_id: 1 })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
