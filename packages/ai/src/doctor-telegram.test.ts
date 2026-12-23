import { afterEach, describe, expect, it, vi } from "vitest";
import {
  doctorMiniAppReplyMarkup,
  doctorMiniAppUrl,
  resetDoctorBotUsernameCache,
  resolveDoctorBotUsername,
  sendDoctorTelegramMessage,
} from "./doctor-telegram.js";

afterEach(() => {
  resetDoctorBotUsernameCache();
});

describe("sendDoctorTelegramMessage", () => {
  it("includes an inline web_app button when replyMarkup is set", async () => {
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "",
    })) as unknown as typeof fetch;
    const replyMarkup = doctorMiniAppReplyMarkup("https://app.example.uz", "today");
    const result = await sendDoctorTelegramMessage({
      token: "tok",
      chatId: "42",
      text: "Yangi qabul",
      replyMarkup,
      fetchFn,
    });
    expect(result).toEqual({ status: "sent" });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [, init] = (fetchFn as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [
      string,
      { body: string },
    ];
    const body = JSON.parse(init.body) as {
      reply_markup?: { inline_keyboard: Array<Array<{ web_app?: { url: string } }>> };
    };
    expect(body.reply_markup?.inline_keyboard[0]?.[0]?.web_app?.url).toBe(
      "https://app.example.uz/tg?tab=today",
    );
  });
});

describe("doctorMiniAppUrl", () => {
  it("opens the Mini App on the requested tab", () => {
    expect(doctorMiniAppUrl("https://app.example.uz/", "chats")).toBe(
      "https://app.example.uz/tg?tab=chats",
    );
  });
});

describe("resolveDoctorBotUsername", () => {
  it("prefers DOCTOR_BOT_USERNAME and otherwise caches getMe", async () => {
    expect(
      await resolveDoctorBotUsername({
        env: { DOCTOR_BOT_USERNAME: "@ShifoDoctorBot" },
        token: "tok",
      }),
    ).toBe("ShifoDoctorBot");

    const fetchFn = vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true, result: { username: "CachedBot" } }),
    })) as unknown as typeof fetch;
    const first = await resolveDoctorBotUsername({
      env: {},
      token: "tok",
      fetchFn,
      now: 1_000,
    });
    const second = await resolveDoctorBotUsername({
      env: {},
      token: "tok",
      fetchFn,
      now: 2_000,
    });
    expect(first).toBe("CachedBot");
    expect(second).toBe("CachedBot");
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});
