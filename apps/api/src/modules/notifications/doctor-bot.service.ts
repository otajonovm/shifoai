import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  doctorBotTokenFromEnv,
  doctorMiniAppReplyMarkup,
  resolveDoctorBotUsername,
  sendDoctorTelegramMessage,
  webAppUrlFromEnv,
  type DoctorMiniAppTab,
} from "@shifoai/ai";
import { withClinic, type PrismaClient } from "@shifoai/db";
import type { DoctorBotLinkStatus } from "@shifoai/schemas";
import { dbStatusToUi, UI_STATUS_LABEL } from "@shifoai/schemas";
import { PRISMA } from "../../common/prisma.module.js";
import {
  DOCTOR_BOT_LINK_TTL_MS,
  doctorBotDeepLink,
  generateDoctorBotLinkToken,
  hashDoctorBotLinkToken,
  isDoctorBotLinkTokenExpired,
  isWellFormedDoctorBotLinkToken,
} from "../../auth/telegram-link.js";

type LinkTokenLookupRow = {
  clinic_id: string;
  user_id: string;
  expires_at: Date;
  used_at: Date | null;
};

type ChatLookupRow = { clinic_id: string };

type TelegramUserLookupRow = {
  user_id: string;
  clinic_id: string;
  is_active: boolean;
};

const CONNECT_HINT =
  "ShifoAI kabinetida Sozlamalar → Bildirishnomalar bo'limini oching va «Shifokor botini ulash» tugmasini bosing.";

@Injectable()
export class DoctorBotService {
  private readonly logger = new Logger(DoctorBotService.name);

  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async getStatus(clinicId: string): Promise<DoctorBotLinkStatus> {
    return this.statusForClinic(clinicId, null, null);
  }

  async issueLinkToken(clinicId: string, userId: string): Promise<DoctorBotLinkStatus> {
    const token = generateDoctorBotLinkToken();
    const tokenHash = hashDoctorBotLinkToken(token);
    const expiresAt = new Date(Date.now() + DOCTOR_BOT_LINK_TTL_MS);

    await withClinic(this.prisma, clinicId, async (tx) => {
      await tx.telegramLinkToken.updateMany({
        where: { userId, clinicId, usedAt: null },
        data: { usedAt: new Date() },
      });
      await tx.telegramLinkToken.create({
        data: {
          userId,
          clinicId,
          tokenHash,
          expiresAt,
        },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId: userId,
          action: "notifications.doctor_bot.link_token",
          entityType: "user",
          entityId: userId,
          metadata: { expiresAt: expiresAt.toISOString() },
        },
      });
    });

    return this.statusForClinic(clinicId, token, expiresAt);
  }

  async unlink(clinicId: string, userId: string): Promise<DoctorBotLinkStatus> {
    await withClinic(this.prisma, clinicId, async (tx) => {
      await tx.clinic.update({
        where: { id: clinicId },
        data: { doctorTelegramChatId: null },
      });
      await tx.user.update({
        where: { id: userId },
        data: { telegramUserId: null },
      });
      await tx.telegramLinkToken.updateMany({
        where: { userId, clinicId, usedAt: null },
        data: { usedAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId: userId,
          action: "notifications.doctor_bot.unlink",
          entityType: "clinic",
          entityId: clinicId,
        },
      });
    });
    return this.statusForClinic(clinicId, null, null);
  }

  async handleUpdate(body: unknown): Promise<void> {
    const message = readTelegramMessage(body);
    if (!message) return;
    const text = message.text.trim();
    const chatId = String(message.chatId);
    const telegramUserId = String(message.fromId ?? message.chatId);

    if (text === "/start" || text.startsWith("/start ")) {
      const payload = text.slice("/start".length).trim();
      if (payload) {
        await this.handleStartToken(chatId, telegramUserId, payload);
        return;
      }
      await this.handleStartBare(chatId);
      return;
    }

    if (text === "/today" || text === "/bugun" || text.startsWith("/today@") || text.startsWith("/bugun@")) {
      await this.handleToday(chatId);
    }
  }

  private async statusForClinic(
    clinicId: string,
    token: string | null,
    expiresAt: Date | null,
  ): Promise<DoctorBotLinkStatus> {
    const configured = Boolean(doctorBotTokenFromEnv());
    const botUsername = configured ? await resolveDoctorBotUsername({}) : null;
    const clinic = await withClinic(this.prisma, clinicId, (tx) =>
      tx.clinic.findFirstOrThrow({ where: { id: clinicId } }),
    );
    const chatId = clinic.doctorTelegramChatId;
    return {
      configured,
      botUsername,
      linked: Boolean(chatId),
      chatId,
      deepLink: token ? doctorBotDeepLink(botUsername, token) : null,
      expiresAt: expiresAt?.toISOString() ?? null,
    };
  }

  private async handleStartToken(
    chatId: string,
    telegramUserId: string,
    rawToken: string,
  ): Promise<void> {
    if (!isWellFormedDoctorBotLinkToken(rawToken)) {
      await this.reply(chatId, "Ulanish kodi yaroqsiz. ShifoAI Sozlamalaridan yangi havola oling.");
      return;
    }
    const tokenHash = hashDoctorBotLinkToken(rawToken);
    const found = await this.prisma.$queryRaw<LinkTokenLookupRow[]>`
      SELECT * FROM doctor_bot_lookup_link_token(${tokenHash})
    `;
    const row = found[0];
    if (!row || row.used_at || isDoctorBotLinkTokenExpired(new Date(row.expires_at))) {
      await this.reply(
        chatId,
        "Ulanish kodi yaroqsiz yoki muddati o'tgan. ShifoAI Sozlamalaridan yangi havola oling.",
      );
      return;
    }

    const existingUser = await this.prisma.$queryRaw<TelegramUserLookupRow[]>`
      SELECT * FROM doctor_bot_lookup_telegram_user(${telegramUserId})
    `;
    const previousUser = existingUser[0];
    if (previousUser && previousUser.user_id !== row.user_id) {
      await withClinic(this.prisma, previousUser.clinic_id, async (tx) => {
        await tx.user.update({
          where: { id: previousUser.user_id },
          data: { telegramUserId: null },
        });
      });
    }

    const existingChat = await this.prisma.$queryRaw<ChatLookupRow[]>`
      SELECT * FROM doctor_bot_lookup_chat(${chatId})
    `;
    const previousClinicId = existingChat[0]?.clinic_id;
    if (previousClinicId && previousClinicId !== row.clinic_id) {
      await withClinic(this.prisma, previousClinicId, async (tx) => {
        await tx.clinic.update({
          where: { id: previousClinicId },
          data: { doctorTelegramChatId: null },
        });
      });
    }

    const clinicName = await withClinic(this.prisma, row.clinic_id, async (tx) => {
      const claimed = await tx.telegramLinkToken.updateMany({
        where: {
          tokenHash,
          clinicId: row.clinic_id,
          userId: row.user_id,
          usedAt: null,
        },
        data: { usedAt: new Date() },
      });
      if (claimed.count === 0) {
        return null;
      }
      await tx.user.update({
        where: { id: row.user_id },
        data: { telegramUserId },
      });
      const clinic = await tx.clinic.update({
        where: { id: row.clinic_id },
        data: { doctorTelegramChatId: chatId },
      });
      await tx.auditLog.create({
        data: {
          clinicId: row.clinic_id,
          actorType: "doctor",
          actorId: row.user_id,
          action: "notifications.doctor_bot.link",
          entityType: "clinic",
          entityId: row.clinic_id,
        },
      });
      return clinic.name;
    });

    if (!clinicName) {
      await this.reply(
        chatId,
        "Ulanish kodi yaroqsiz yoki muddati o'tgan. ShifoAI Sozlamalaridan yangi havola oling.",
      );
      return;
    }

    await this.reply(
      chatId,
      `Assalomu alaykum! ${clinicName} ShifoAI shifokor botiga ulandi. Bildirishnomalar shu yerga keladi.`,
      "today",
    );
  }

  private async handleStartBare(chatId: string): Promise<void> {
    const clinicId = await this.clinicIdForChat(chatId);
    if (!clinicId) {
      await this.reply(chatId, CONNECT_HINT);
      return;
    }
    const clinicName = await withClinic(this.prisma, clinicId, async (tx) => {
      const clinic = await tx.clinic.findFirst({ where: { id: clinicId } });
      return clinic?.name ?? "Klinikangiz";
    });
    await this.reply(
      chatId,
      `Assalomu alaykum! ${clinicName} ulangan. Bugungi qabullar uchun /bugun yozing yoki Mini ilovani oching.`,
      "today",
    );
  }

  private async handleToday(chatId: string): Promise<void> {
    const clinicId = await this.clinicIdForChat(chatId);
    if (!clinicId) {
      await this.reply(chatId, CONNECT_HINT);
      return;
    }

    const summary = await withClinic(this.prisma, clinicId, async (tx) => {
      const date = tashkentYmd();
      const from = new Date(`${date}T00:00:00+05:00`);
      const to = new Date(`${date}T23:59:59.999+05:00`);
      const rows = await tx.appointment.findMany({
        where: { clinicId, startsAt: { gte: from, lte: to } },
        include: {
          patient: { select: { fullName: true } },
          service: { select: { name: true } },
        },
        orderBy: { startsAt: "asc" },
      });
      if (rows.length === 0) {
        return `Bugun (${date}, Toshkent UTC+5) qabul yo'q.`;
      }
      const lines = rows.slice(0, 20).map((row) => {
        const time = formatTashkentTime(row.startsAt);
        const status = UI_STATUS_LABEL[dbStatusToUi(row.status, row.startsAt)];
        const patient = row.patient.fullName;
        const service = row.service?.name ? ` · ${row.service.name}` : "";
        return `${time}  ${patient}${service}  (${status})`;
      });
      const extra = rows.length > 20 ? `\n… yana ${rows.length - 20} ta` : "";
      return [`Bugun · ${date} · Toshkent (UTC+5)`, `${rows.length} ta qabul`, "", ...lines].join(
        "\n",
      ) + extra;
    });

    await this.reply(chatId, summary, "today");
  }

  private async clinicIdForChat(chatId: string): Promise<string | null> {
    const found = await this.prisma.$queryRaw<ChatLookupRow[]>`
      SELECT * FROM doctor_bot_lookup_chat(${chatId})
    `;
    return found[0]?.clinic_id ?? null;
  }

  private async reply(chatId: string, text: string, tab?: DoctorMiniAppTab): Promise<void> {
    const send = await sendDoctorTelegramMessage({
      token: doctorBotTokenFromEnv(),
      chatId,
      text,
      replyMarkup: doctorMiniAppReplyMarkup(webAppUrlFromEnv(), tab),
    });
    if (send.status !== "sent") {
      this.logger.warn(
        JSON.stringify({
          event: "doctor_bot_reply_failed",
          status: send.status,
        }),
      );
    }
  }
}

function readTelegramMessage(body: unknown): {
  chatId: number;
  fromId: number | null;
  text: string;
} | null {
  if (!body || typeof body !== "object") return null;
  const message = (body as { message?: unknown }).message;
  if (!message || typeof message !== "object") return null;
  const row = message as {
    text?: unknown;
    chat?: { id?: unknown };
    from?: { id?: unknown };
  };
  if (typeof row.text !== "string" || !row.text.trim()) return null;
  const chatId = row.chat?.id;
  if (typeof chatId !== "number" || !Number.isInteger(chatId)) return null;
  const fromId = row.from?.id;
  return {
    chatId,
    fromId: typeof fromId === "number" && Number.isInteger(fromId) ? fromId : null,
    text: row.text,
  };
}

function tashkentYmd(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tashkent",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function formatTashkentTime(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tashkent",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}
