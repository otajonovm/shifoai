import { expect, it } from "vitest";
import {
  defaultTelegramCapabilities,
  inboundMessageSchema,
  type ChannelAdapter,
} from "./index.js";

it("parses an inbound message through a channel adapter", async () => {
  const adapter: ChannelAdapter = {
    channel: "telegram",
    capabilities: defaultTelegramCapabilities,
    parseInbound(raw: unknown) {
      return inboundMessageSchema.parse(raw);
    },
    async send() {
      return { externalMessageId: "out_1" };
    },
  };

  expect(adapter.capabilities).toEqual({
    canInitiate: false,
    windowHours: null,
    buttons: true,
    voice: true,
  });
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
