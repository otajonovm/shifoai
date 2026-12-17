import { expect, it } from "vitest";
import type { ConversationsService } from "../modules/conversations/conversations.service.js";
import { WebhooksController } from "./webhooks.controller.js";

it("acknowledges a generic webhook without reading the body", () => {
  const controller = new WebhooksController({} as ConversationsService);
  expect(controller.accept("instagram")).toEqual({ accepted: true });
});
