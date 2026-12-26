import { expect, it } from "vitest";
import { TelegramBusinessAdapter } from "./telegram-business.js";
import { defaultTelegramCapabilities, inboundMessageSchema, type ChannelAdapter } from "./types.js";

it("parses an inbound message through a channel adapter", async () => {
  const adapter: ChannelAdapter = {
    channel: "telegram",
    capabilities: defaultTelegramCapabilities,
    parseInbound(raw: unknown) {
      return inboundMessageSchema.parse(raw);
    },
    parseWebhook() {
      return { kind: "ignored" };
    },
    async send() {
      return { externalMessageId: "out_1" };
    },
    async sendText() {
      return { externalMessageId: "out_1" };
    },
    verifyWebhookSecret(header) {
      return header === "secret";
    },
  };

  expect(adapter.capabilities.windowHours).toBe(24);
  expect(
    adapter.parseInbound({
      channel: "telegram",
      externalAccountId: "acct_1",
      externalUserId: "user_1",
      externalMessageId: "msg_1",
      text: null,
      sentAt: "2026-12-17T00:00:00.000Z",
    }).externalMessageId,
  ).toBe("msg_1");
  await expect(
    adapter.send({
      channel: "telegram",
      externalAccountId: "acct_1",
      externalUserId: "user_1",
      text: "Salom",
    }),
  ).resolves.toEqual({ externalMessageId: "out_1" });
});

it("parses Telegram Business webhook and verifies secret", () => {
  const adapter = new TelegramBusinessAdapter("token", "whsec");
  expect(adapter.verifyWebhookSecret("whsec")).toBe(true);
  expect(adapter.verifyWebhookSecret("wrong")).toBe(false);

  const event = adapter.parseWebhook({
    business_message: {
      message_id: 42,
      date: 1_700_000_000,
      text: "Salom, plomba kerak",
      from: { id: 77, first_name: "Dilnoza" },
      chat: { id: 77 },
      business_connection_id: "bc_1",
    },
  });
  expect(event.kind).toBe("business_message");
  if (event.kind === "business_message") {
    expect(event.inbound.externalMessageId).toBe("42");
    expect(event.inbound.businessConnectionId).toBe("bc_1");
    expect(event.inbound.externalChatId).toBe("77");
    expect(event.inbound.externalUserId).toBe("77");
    expect(event.inbound.text).toContain("plomba");
  }

  const ownerReply = adapter.parseWebhook({
    business_message: {
      message_id: 43,
      date: 1_700_000_100,
      text: "Ertaga 10:00 ga yozib qo'ydim",
      from: { id: 900, first_name: "Aziz" },
      chat: { id: 77, first_name: "Dilnoza" },
      business_connection_id: "bc_1",
    },
  });
  expect(ownerReply.kind).toBe("business_message");
  if (ownerReply.kind === "business_message") {
    expect(ownerReply.inbound.externalChatId).toBe("77");
    expect(ownerReply.inbound.externalUserId).toBe("900");
    expect(ownerReply.inbound.chatDisplayName).toBe("Dilnoza");
    expect(ownerReply.inbound.externalUserName).toBe("Aziz");
  }

  const link = adapter.parseWebhook({
    business_connection: {
      id: "bc_link",
      user: { id: 1, first_name: "Dr" },
      is_enabled: true,
    },
  });
  expect(link).toMatchObject({
    kind: "business_connection",
    businessConnectionId: "bc_link",
    canReply: true,
    isEnabled: true,
  });

  const rights = adapter.parseWebhook({
    business_connection: {
      id: "bc_rights",
      user: { id: 3, first_name: "Dr" },
      is_enabled: true,
      rights: { can_reply: true, can_read_messages: true },
    },
  });
  expect(rights).toMatchObject({
    kind: "business_connection",
    businessConnectionId: "bc_rights",
    isEnabled: true,
    canReply: true,
  });

  const staleFalse = adapter.parseWebhook({
    business_connection: {
      id: "bc_stale",
      user: { id: 4, first_name: "Dr" },
      is_enabled: true,
      can_reply: false,
      rights: { can_reply: true },
    },
  });
  expect(staleFalse).toMatchObject({
    kind: "business_connection",
    isEnabled: true,
    canReply: true,
  });

  const paused = adapter.parseWebhook({
    business_connection: {
      id: "bc_off",
      user: { id: 2, username: "dr" },
      is_enabled: false,
      can_reply: false,
    },
  });
  expect(paused).toMatchObject({
    kind: "business_connection",
    isEnabled: false,
    canReply: false,
    username: "dr",
  });

  const replyOff = adapter.parseWebhook({
    business_connection: {
      id: "bc_noreply",
      user: { id: 6, username: "dr" },
      is_enabled: true,
      rights: { can_read_messages: true },
    },
  });
  expect(replyOff).toMatchObject({
    kind: "business_connection",
    isEnabled: true,
    canReply: false,
  });

  const start = adapter.parseWebhook({
    message: {
      message_id: 1,
      text: "/start connect_abc_DEF-123",
      from: { id: 9, first_name: "Dr", username: "dr_a" },
      chat: { id: 9 },
    },
  });
  expect(start).toMatchObject({
    kind: "start_connect",
    token: "abc_DEF-123",
    telegramUserId: "9",
    username: "dr_a",
  });
});
