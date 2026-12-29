import { afterEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@shifoai/db";
import { handleDoctorBotUpdate } from "./doctor-bot-handler.js";
import { hashTelegramLinkToken } from "./doctor-bot.js";
import { buildDoctorCommandSystemPrompt } from "./doctor-command-parse.js";

const RAW_TOKEN = "link_abcdefghijklmnopqrstuvwxyz123456";
const BOT_TOKEN = "doctor-bot-token-secret";
const CHAT_ID = 4242;
const TELEGRAM_USER_ID = 9001;

function telegramFetch() {
  return vi.fn(async (_input: string, _init?: RequestInit) => new Response("{}", { status: 200 }));
}

function sentTexts(fetchFn: ReturnType<typeof telegramFetch>): string[] {
  return fetchFn.mock.calls
    .filter(([url]) => String(url).includes("/sendMessage"))
    .map(([, init]) => {
      const body = JSON.parse(String(init?.body)) as { text?: string };
      return body.text ?? "";
    });
}

describe("doctor command medical safety prompt", () => {
  it("includes diagnosis, medication and confirmation guardrails", () => {
    const prompt = buildDoctorCommandSystemPrompt({
      clinicName: "Test Clinic",
      now: new Date("2026-12-27T05:00:00.000Z"),
      services: [],
    });
    expect(prompt).toContain("tashxis qo'ymang");
    expect(prompt).toContain("dori/treatment tavsiya qilmang");
    expect(prompt).toContain("tasdiqlash talab qiling");
  });

  it("masks prior doctor context before it is sent to the model", () => {
    const prompt = buildDoctorCommandSystemPrompt({
      clinicName: "Test Clinic",
      now: new Date("2026-12-27T05:00:00.000Z"),
      services: [],
      context: {
        transcript: "Alisherga +998901112233",
        intent: "create_appointment",
        args: { patientName: "Alisher", phone: "+998901112233" },
      },
    });
    expect(prompt).not.toContain("+998901112233");
    expect(prompt).not.toContain("Alisher");
    expect(prompt).toContain("add_payment");
  });
});

function linkUpdate() {
  return {
    update_id: 1,
    message: {
      message_id: 10,
      text: `/start ${RAW_TOKEN}`,
      chat: { id: CHAT_ID },
      from: { id: TELEGRAM_USER_ID },
    },
  };
}

describe("handleDoctorBotUpdate /start link_", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("replies with the clinic name after a successful token consume", async () => {
    const queryRaw = vi.fn(async () => [
      { clinic_id: "clinic01nur", user_id: "user01aziz", clinic_name: "Nur Dental" },
    ]);
    const fetchFn = telegramFetch();

    await handleDoctorBotUpdate({
      prisma: { $queryRaw: queryRaw } as unknown as PrismaClient,
      update: linkUpdate(),
      token: BOT_TOKEN,
      webAppUrl: "https://app.shifoai.uz",
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(sentTexts(fetchFn)).toEqual([
      "Nur Dental uchun Shifokor boti ulandi. Mini-ilovani ochishingiz mumkin.",
    ]);
  });

  it("asks for a new link when consume returns no row", async () => {
    const queryRaw = vi.fn(async () => []);
    const fetchFn = telegramFetch();

    await handleDoctorBotUpdate({
      prisma: { $queryRaw: queryRaw } as unknown as PrismaClient,
      update: linkUpdate(),
      token: BOT_TOKEN,
      webAppUrl: "https://app.shifoai.uz",
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    expect(sentTexts(fetchFn)).toEqual([
      "Havola yaroqsiz yoki muddati o'tgan. Sozlamalardan yangi ulash havolasini oling.",
    ]);
  });

  it("logs SQL failures without leaking the raw token, token hash, or bot token", async () => {
    const sqlError = new Error('column reference "clinic_id" is ambiguous');
    const queryRaw = vi.fn(async () => {
      throw sqlError;
    });
    const fetchFn = telegramFetch();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await handleDoctorBotUpdate({
      prisma: { $queryRaw: queryRaw } as unknown as PrismaClient,
      update: linkUpdate(),
      token: BOT_TOKEN,
      webAppUrl: "https://app.shifoai.uz",
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    expect(errorSpy).toHaveBeenCalledWith("[doctor-bot] link start failed:", sqlError.message);
    const logged = JSON.stringify(errorSpy.mock.calls);
    expect(logged).not.toContain(RAW_TOKEN);
    expect(logged).not.toContain(hashTelegramLinkToken(RAW_TOKEN));
    expect(logged).not.toContain(BOT_TOKEN);
    expect(sentTexts(fetchFn)).toEqual(["Ulash amalga oshmadi. Keyinroq qayta urinib ko'ring."]);
  });

  it("tells the doctor when the Telegram account is already linked", async () => {
    const queryRaw = vi.fn(async () => {
      throw new Error("telegram_user_already_linked");
    });
    const fetchFn = telegramFetch();
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    await handleDoctorBotUpdate({
      prisma: { $queryRaw: queryRaw } as unknown as PrismaClient,
      update: linkUpdate(),
      token: BOT_TOKEN,
      webAppUrl: "https://app.shifoai.uz",
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    expect(sentTexts(fetchFn)).toEqual([
      "Bu Telegram akkaunt boshqa shifokorga ulangan. Avval eski ulanishni uzing.",
    ]);
  });
});
