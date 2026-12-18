import { expect, it } from "vitest";
import {
  telegramConnectionSchema,
  telegramLinkRequestSchema,
} from "./channels.js";

it("accepts a Telegram Business connection snapshot", () => {
  const parsed = telegramConnectionSchema.parse({
    status: "disconnected",
    businessConnectionId: null,
    businessConnectionSummary: null,
    botConfigured: false,
    botUsername: null,
    webhookPath: "/webhooks/telegram",
    webhookUrl: null,
    account: null,
    isEnabled: null,
    canReply: null,
    lastSyncedAt: null,
    doctorLinked: false,
    pendingLink: null,
  });
  expect(parsed.status).toBe("disconnected");
});

it("rejects a placeholder business connection id", () => {
  const result = telegramLinkRequestSchema.safeParse({
    businessConnectionId: "pending_nur",
  });
  expect(result.success).toBe(false);
});

it("accepts a pasted business connection id", () => {
  expect(
    telegramLinkRequestSchema.parse({ businessConnectionId: "AAcs_bc.1" }).businessConnectionId,
  ).toBe("AAcs_bc.1");
});
