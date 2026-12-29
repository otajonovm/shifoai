import { NotFoundException, UnauthorizedException } from "@nestjs/common";
import { expect, it } from "vitest";
import type { ConversationsService } from "../modules/conversations/conversations.service.js";
import { WebhooksController } from "./webhooks.controller.js";

it("rejects an unknown webhook channel", () => {
  const controller = new WebhooksController({} as ConversationsService, {} as never);
  expect(() => controller.accept("whatsapp")).toThrow(NotFoundException);
});

it("forwards a business connection with the clinic slug", async () => {
  const calls: Array<{ body: unknown; slug?: string }> = [];
  const controller = new WebhooksController({
    verifyTelegramSecret: () => true,
    handleTelegramWebhook: async (body: unknown, slug?: string) => {
      calls.push({ body, slug });
      return { accepted: true as const };
    },
  } as unknown as ConversationsService, {} as never);
  const body = { business_connection: { id: "bc_1", user: { id: 1 }, is_enabled: false } };
  await controller.telegramForClinic("nur", "secret", body);
  expect(calls).toEqual([{ body, slug: "nur" }]);
});

it("rejects a telegram webhook with the wrong secret", async () => {
  const controller = new WebhooksController({
    verifyTelegramSecret: () => false,
    handleTelegramWebhook: async () => ({ accepted: true as const }),
  } as unknown as ConversationsService, {} as never);
  await expect(controller.telegram("nope", {})).rejects.toBeInstanceOf(UnauthorizedException);
});
