import { createHmac } from "node:crypto";
import { expect, it } from "vitest";
import {
  parseInstagramWebhook,
  verifyInstagramWebhookChallenge,
  verifyInstagramWebhookSignature,
} from "./instagram.js";

it("accepts a matching webhook challenge and rejects a bad token", () => {
  expect(
    verifyInstagramWebhookChallenge({
      mode: "subscribe",
      verifyToken: "verify-me",
      challenge: "12345",
      expectedToken: "verify-me",
    }),
  ).toBe("12345");
  expect(
    verifyInstagramWebhookChallenge({
      mode: "subscribe",
      verifyToken: "wrong",
      challenge: "12345",
      expectedToken: "verify-me",
    }),
  ).toBeNull();
});

it("validates X-Hub-Signature-256 against the raw body", () => {
  const body = '{"object":"instagram"}';
  const secret = "app-secret";
  const header = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
  expect(verifyInstagramWebhookSignature(body, header, secret)).toBe(true);
  expect(verifyInstagramWebhookSignature(body, header, "other")).toBe(false);
  expect(verifyInstagramWebhookSignature(body, undefined, secret)).toBe(false);
});

it("parses inbound DMs and doctor echoes, and ignores receipts", () => {
  const events = parseInstagramWebhook({
    object: "instagram",
    entry: [
      {
        id: "178414000",
        messaging: [
          {
            sender: { id: "patient_1" },
            recipient: { id: "178414000" },
            timestamp: 1,
            message: { mid: "mid_in", text: "Salom" },
          },
          {
            sender: { id: "178414000" },
            recipient: { id: "patient_1" },
            timestamp: 2,
            message: { mid: "mid_echo", text: "Javob", is_echo: true },
          },
          {
            sender: { id: "patient_1" },
            recipient: { id: "178414000" },
            read: { mid: "mid_in" },
          },
        ],
      },
    ],
  });
  expect(events.map((event) => event.kind)).toEqual(["inbound", "echo", "ignored"]);
});
