import { createHash, createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  TelegramLoginWidgetError,
  telegramLoginDataCheckString,
  verifyTelegramLoginWidget,
} from "./telegram-login-widget.js";

const botToken = "123456:TEST_DOCTOR_BOT";
const authDate = 1_700_000_000;

function signedPayload(overrides: Record<string, string | number> = {}) {
  const payload = {
    id: 4242,
    first_name: "Aziz",
    username: "azizdoc",
    auth_date: authDate,
    ...overrides,
  };
  const hash = createHmac("sha256", createHash("sha256").update(botToken).digest())
    .update(telegramLoginDataCheckString({ ...payload, hash: "00".repeat(32) }))
    .digest("hex");
  return { ...payload, hash };
}

describe("verifyTelegramLoginWidget", () => {
  it("accepts a fresh payload signed with the doctor bot token", () => {
    expect(verifyTelegramLoginWidget(signedPayload(), botToken, authDate + 60)).toEqual({ id: 4242 });
  });

  it("rejects a tampered hash", () => {
    const payload = signedPayload();
    payload.hash = "ab".repeat(32);
    expect(() => verifyTelegramLoginWidget(payload, botToken, authDate + 60)).toThrow(
      TelegramLoginWidgetError,
    );
  });

  it("rejects a stale auth_date older than one day", () => {
    expect(() =>
      verifyTelegramLoginWidget(signedPayload(), botToken, authDate + 24 * 60 * 60 + 5),
    ).toThrow(TelegramLoginWidgetError);
  });

  it("rejects a payload signed with a different bot token", () => {
    expect(() => verifyTelegramLoginWidget(signedPayload(), "other-token", authDate + 10)).toThrow(
      TelegramLoginWidgetError,
    );
  });
});
