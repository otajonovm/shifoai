import { UnauthorizedException } from "@nestjs/common";
import { afterEach, expect, it } from "vitest";
import type { ConversationsService } from "../modules/conversations/conversations.service.js";
import type { DoctorBotService } from "../modules/notifications/doctor-bot.service.js";
import { WebhooksController } from "./webhooks.controller.js";

afterEach(() => {
  delete process.env["DOCTOR_BOT_WEBHOOK_SECRET"];
});

function controllerWith(
  conversations: Partial<ConversationsService> = {},
  doctorBot: Partial<DoctorBotService> = {},
): WebhooksController {
  return new WebhooksController(
    conversations as ConversationsService,
    doctorBot as DoctorBotService,
  );
}

it("acknowledges a generic webhook without reading the body", () => {
  const controller = controllerWith();
  expect(controller.accept("instagram")).toEqual({ accepted: true });
});

it("forwards a business connection with the clinic slug", async () => {
  const calls: Array<{ body: unknown; slug?: string }> = [];
  const controller = controllerWith({
    verifyTelegramSecret: () => true,
    handleTelegramWebhook: async (body: unknown, slug?: string) => {
      calls.push({ body, slug });
      return { accepted: true as const };
    },
  });
  const body = { business_connection: { id: "bc_1", user: { id: 1 }, is_enabled: false } };
  await controller.telegramForClinic("nur", "secret", body);
  expect(calls).toEqual([{ body, slug: "nur" }]);
});

it("rejects a telegram webhook with the wrong secret", async () => {
  const controller = controllerWith({
    verifyTelegramSecret: () => false,
    handleTelegramWebhook: async () => ({ accepted: true as const }),
  });
  await expect(controller.telegram("nope", {})).rejects.toBeInstanceOf(UnauthorizedException);
});

it("rejects a doctor telegram webhook with the wrong secret", async () => {
  process.env["DOCTOR_BOT_WEBHOOK_SECRET"] = "expected-secret";
  const controller = controllerWith(
    {},
    {
      handleUpdate: async () => undefined,
    },
  );
  await expect(controller.doctorTelegram("nope", {})).rejects.toBeInstanceOf(
    UnauthorizedException,
  );
});

it("acks a doctor telegram /start update after a matching secret", async () => {
  process.env["DOCTOR_BOT_WEBHOOK_SECRET"] = "expected-secret";
  const updates: unknown[] = [];
  const controller = controllerWith(
    {},
    {
      handleUpdate: async (body: unknown) => {
        updates.push(body);
      },
    },
  );
  const body = {
    message: { text: "/start abcdefghijklmnop", chat: { id: 42 }, from: { id: 42 } },
  };
  await expect(controller.doctorTelegram("expected-secret", body)).resolves.toEqual({ ok: true });
  expect(updates).toEqual([body]);
});
