import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  assertTelegramUserLink,
  TelegramInitDataError,
  verifyTelegramInitData,
} from "./telegram-init-data.js";

const botToken = "123456:TEST_TOKEN";
const authDate = "1700000000";
const user = JSON.stringify({ id: 42 });

function signedInitData(token: string): string {
  const dataCheckString = `auth_date=${authDate}\nuser=${user}`;
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const hash = createHmac("sha256", secret).update(dataCheckString).digest("hex");
  return new URLSearchParams({ auth_date: authDate, user, hash }).toString();
}

describe("verifyTelegramInitData", () => {
  it("accepts a fresh initData payload signed with WebAppData", () => {
    const userId = verifyTelegramInitData(signedInitData(botToken), botToken, 1700000100);
    expect(userId).toEqual({ id: 42 });
  });

  it("rejects a tampered hash", () => {
    const initData = signedInitData(botToken).replace(/hash=[0-9a-f]+/, `hash=${"ab".repeat(32)}`);
    expect(() => verifyTelegramInitData(initData, botToken, 1700000100)).toThrow(TelegramInitDataError);
  });

  it("rejects an expired auth_date", () => {
    try {
      verifyTelegramInitData(signedInitData(botToken), botToken, 1700000000 + 60 * 60 + 5);
    } catch (error) {
      expect(error).toBeInstanceOf(TelegramInitDataError);
      expect((error as TelegramInitDataError).statusCode).toBe(401);
    }
  });

  it("rejects a payload signed with the wrong bot token", () => {
    expect(() => verifyTelegramInitData(signedInitData(botToken), "other-token", 1700000100)).toThrow(
      TelegramInitDataError,
    );
  });

  it("rejects a missing hash", () => {
    expect(() => verifyTelegramInitData("auth_date=1700000000", botToken)).toThrow(
      /Missing initData hash/,
    );
  });
});

describe("assertTelegramUserLink", () => {
  it("returns 403 when the Telegram user is not linked", () => {
    expect(() => assertTelegramUserLink(42, "42")).not.toThrow();
    try {
      assertTelegramUserLink(42, "99");
    } catch (error) {
      expect(error).toBeInstanceOf(TelegramInitDataError);
      expect((error as TelegramInitDataError).statusCode).toBe(403);
    }
    expect(() => assertTelegramUserLink(42, null)).toThrow(TelegramInitDataError);
  });
});
