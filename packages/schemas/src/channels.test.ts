import { expect, it } from "vitest";
import {
  instagramConnectionSchema,
  instagramConnectionTestSchema,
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

it("accepts an Instagram connection snapshot without tokens", () => {
  const parsed = instagramConnectionSchema.parse({
    configured: false,
    webhookUrl: "https://api.example/webhooks/instagram",
    redirectUri: "https://api.example/api/v1/channels/instagram/callback",
    connected: false,
    isEnabled: false,
    username: null,
    igAccountId: null,
    tokenExpiresAt: null,
    lastWebhookAt: null,
    status: "disconnected",
    displayName: null,
    webhookSubscribed: false,
  });
  expect(parsed.configured).toBe(false);
  expect(parsed.webhookSubscribed).toBe(false);
  expect(parsed).not.toHaveProperty("accessToken");
});

it("accepts an Instagram connection test snapshot without tokens", () => {
  const parsed = instagramConnectionTestSchema.parse({
    ok: true,
    username: "clinic_ig",
    igAccountId: "ig-account-1",
    status: "connected",
    message: "Instagram ulanishi tasdiqlandi.",
    profile: { igAccountId: "ig-account-1", username: "clinic_ig", displayName: "Clinic IG" },
    webhookSubscribed: true,
    subscribedApps: [{ id: "app-1", name: "ShifoAI", subscribed_fields: ["messages"] }],
    subscriptionError: null,
  });
  expect(parsed.webhookSubscribed).toBe(true);
  expect(parsed).not.toHaveProperty("accessToken");
});
