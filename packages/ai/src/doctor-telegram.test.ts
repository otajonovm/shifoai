import { describe, expect, it, vi } from "vitest";
import {
  doctorAlertKeyboard,
  sendDoctorTelegramMessage,
} from "./doctor-telegram.js";
import {
  hashTelegramLinkToken,
  parseDoctorBotCallback,
  verifyDoctorBotWebhookSecret,
} from "./doctor-bot.js";

describe("sendDoctorTelegramMessage", () => {
  it("posts inline web_app and callback_query buttons", async () => {
    const fetchFn = vi.fn(async (_input: string, _init?: RequestInit) => new Response("{}", { status: 200 }));
    const replyMarkup = doctorAlertKeyboard({
      webAppUrl: "https://app.shifoai.uz",
      eventType: "HANDOFF_REQUESTED",
      conversationId: "conv01handoffclinic",
    });
    const result = await sendDoctorTelegramMessage({
      token: "doctor-token",
      chatId: "1001",
      text: "Sizni kutmoqda",
      replyMarkup,
      fetchFn: fetchFn as unknown as typeof fetch,
    });
    expect(result).toEqual({ status: "sent" });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const init = fetchFn.mock.calls[0]?.[1];
    const body = JSON.parse(String(init?.body));
    expect(body.reply_markup.inline_keyboard[0][0].web_app.url).toBe(
      "https://app.shifoai.uz/chats?c=conv01handoffclinic",
    );
    expect(body.reply_markup.inline_keyboard[1][0].callback_data).toBe(
      "v1:conv:conv01handoffclinic:pause",
    );
    expect(JSON.stringify(body)).not.toMatch(/\+998/);
  });
});

describe("doctor bot helpers", () => {
  it("hashes link tokens with sha256 hex", () => {
    expect(hashTelegramLinkToken("link_abc")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashTelegramLinkToken("link_abc")).toBe(hashTelegramLinkToken("link_abc"));
    expect(hashTelegramLinkToken("link_abc")).not.toBe(hashTelegramLinkToken("link_abd"));
  });

  it("compares webhook secrets with timing-safe equality", () => {
    expect(verifyDoctorBotWebhookSecret("secret-value", "secret-value")).toBe(true);
    expect(verifyDoctorBotWebhookSecret("secret-value", "other-value!")).toBe(false);
    expect(verifyDoctorBotWebhookSecret(undefined, "secret-value")).toBe(false);
    expect(verifyDoctorBotWebhookSecret("anything", null)).toBe(true);
  });

  it("parses PII-free callback_data and rejects unknown actions", () => {
    expect(parseDoctorBotCallback("v1:att:appt01keldi0001:came")).toEqual({
      kind: "appointment",
      appointmentId: "appt01keldi0001",
      action: "came",
    });
    expect(parseDoctorBotCallback("v1:conv:conv01handoffclinic:resume")).toEqual({
      kind: "conversation",
      conversationId: "conv01handoffclinic",
      action: "resume",
    });
    expect(parseDoctorBotCallback("v1:att:appt01keldi0001:delete")).toBeNull();
    expect(parseDoctorBotCallback("patient:+998901112233")).toBeNull();
  });
});
