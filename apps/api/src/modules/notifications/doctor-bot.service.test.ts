import { afterEach, describe, expect, it, vi } from "vitest";

const queryRaw = vi.fn();
const withClinic = vi.fn();

vi.mock("@shifoai/db", () => ({
  withClinic: (...args: unknown[]) => withClinic(...args),
}));

vi.mock("@shifoai/ai", async () => {
  const actual = await vi.importActual<typeof import("@shifoai/ai")>("@shifoai/ai");
  return {
    ...actual,
    sendDoctorTelegramMessage: vi.fn(async () => ({ status: "sent" })),
    resolveDoctorBotUsername: vi.fn(async () => "ShifoDoctorBot"),
    doctorBotTokenFromEnv: vi.fn(() => "doctor-token"),
    webAppUrlFromEnv: vi.fn(() => "https://app.example.uz"),
  };
});

import { sendDoctorTelegramMessage } from "@shifoai/ai";
import { hashDoctorBotLinkToken } from "../../auth/telegram-link.js";
import { DoctorBotService } from "./doctor-bot.service.js";

afterEach(() => {
  queryRaw.mockReset();
  withClinic.mockReset();
  vi.mocked(sendDoctorTelegramMessage).mockClear();
});

describe("DoctorBotService /start linking", () => {
  it("links a clinic from a valid start token and replies in Uzbek", async () => {
    const token = "abcdefghijklmnopqrstuvwx";
    const tokenHash = hashDoctorBotLinkToken(token);
    queryRaw.mockImplementation(async (strings: TemplateStringsArray, value: string) => {
      const sql = strings.join("?");
      if (sql.includes("doctor_bot_lookup_link_token")) {
        expect(value).toBe(tokenHash);
        return [
          {
            clinic_id: "clinic01nur",
            user_id: "user01aziz",
            expires_at: new Date(Date.now() + 60_000),
            used_at: null,
          },
        ];
      }
      return [];
    });

    const tx = {
      telegramLinkToken: {
        updateMany: vi.fn(async () => ({ count: 1 })),
      },
      user: { update: vi.fn(async () => ({})) },
      clinic: {
        update: vi.fn(async () => ({ name: "Nur Dental" })),
      },
      auditLog: { create: vi.fn(async () => ({})) },
    };
    withClinic.mockImplementation(async (_prisma, clinicId: string, run: (tx: unknown) => unknown) => {
      expect(clinicId).toBe("clinic01nur");
      return run(tx);
    });

    const service = new DoctorBotService({ $queryRaw: queryRaw } as never);
    await service.handleUpdate({
      message: {
        text: `/start ${token}`,
        chat: { id: 4242 },
        from: { id: 4242 },
      },
    });

    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: "user01aziz" },
      data: { telegramUserId: "4242" },
    });
    expect(tx.clinic.update).toHaveBeenCalledWith({
      where: { id: "clinic01nur" },
      data: { doctorTelegramChatId: "4242" },
    });
    expect(tx.auditLog.create).toHaveBeenCalled();
    expect(sendDoctorTelegramMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        chatId: "4242",
        text: expect.stringMatching(/Nur Dental/),
        replyMarkup: expect.objectContaining({
          inline_keyboard: [
            [
              expect.objectContaining({
                web_app: { url: "https://app.example.uz/tg?tab=today" },
              }),
            ],
          ],
        }),
      }),
    );
  });

  it("rejects an expired start token without writing clinic rows", async () => {
    const token = "abcdefghijklmnopqrstuvwx";
    queryRaw.mockResolvedValue([
      {
        clinic_id: "clinic01nur",
        user_id: "user01aziz",
        expires_at: new Date(Date.now() - 1000),
        used_at: null,
      },
    ]);
    const service = new DoctorBotService({ $queryRaw: queryRaw } as never);
    await service.handleUpdate({
      message: {
        text: `/start ${token}`,
        chat: { id: 7 },
        from: { id: 7 },
      },
    });
    expect(withClinic).not.toHaveBeenCalled();
    expect(sendDoctorTelegramMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringMatching(/muddati o'tgan/),
      }),
    );
  });
});
