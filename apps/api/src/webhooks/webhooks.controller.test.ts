import { expect, it } from "vitest";
import { WebhooksController } from "./webhooks.controller.js";

it("acknowledges a webhook without reading the body", () => {
  expect(new WebhooksController().accept()).toEqual({ accepted: true });
});
