import { randomBytes } from "node:crypto";
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  doctorBotTokenFromEnv,
  doctorBotWebhookSecretFromEnv,
  handleDoctorBotUpdate,
  hashTelegramLinkToken,
  resolveDoctorBotUsername,
  sendDoctorTelegramMessage,
  TELEGRAM_LINK_TOKEN_TTL_MS,
  verifyDoctorBotWebhookSecret,
  webAppUrlFromEnv,
} from "@shifoai/ai";
import { withClinic, type PrismaClient } from "@shifoai/db";
import { canUnlinkSignInMethod } from "../../auth/sign-in-methods.js";
import type {
  DoctorBotLinkTokenResponse,
  DoctorBotStatus,
  DoctorBotUnlinkResponse,
} from "@shifoai/schemas";
import { PRISMA } from "../../common/prisma.module.js";
import { claimDoctorBotUpdate } from "./doctor-bot-dedupe.js";
import {
  closeDoctorBotInboundQueue,
  getDoctorBotInboundQueue,
} from "./doctor-bot-inbound.queue.js";

async function enqueueOrTimeout(update: unknown, updateId: number): Promise<void> {
  const queue = getDoctorBotInboundQueue();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      queue.add("inbound", { update }, { jobId: `doctor-bot-${updateId}` }),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("doctor bot queue timeout")), 1500);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

@Injectable()
export class DoctorBotService {
  private readonly logger = new Logger(DoctorBotService.name);

  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  verifyWebhookSecret(header: string | undefined): boolean {
    return verifyDoctorBotWebhookSecret(header, doctorBotWebhookSecretFromEnv());
  }

  async getStatus(clinicId: string, userId: string): Promise<DoctorBotStatus> {
    const token = doctorBotTokenFromEnv();
    const botUsername = token ? await resolveDoctorBotUsername({ token }) : null;
    const user = await withClinic(this.prisma, clinicId, (tx) =>
      tx.user.findFirst({ where: { id: userId, clinicId } }),
    );
    return {
      configured: Boolean(token),
      botUsername,
      linked: Boolean(user?.telegramUserId),
      telegramChatId: user?.telegramChatId != null ? String(user.telegramChatId) : null,
    };
  }

  async issueLinkToken(clinicId: string, userId: string): Promise<DoctorBotLinkTokenResponse> {
    const token = doctorBotTokenFromEnv();
    if (!token) {
      throw new ServiceUnavailableException("DOCTOR_BOT_TOKEN sozlanmagan.");
    }
    const username = await resolveDoctorBotUsername({ token });
    if (!username) {
      throw new ServiceUnavailableException("Doctor bot username aniqlanmadi.");
    }

    const raw = `link_${randomBytes(24).toString("base64url").slice(0, 32)}`;
    const expiresAt = new Date(Date.now() + TELEGRAM_LINK_TOKEN_TTL_MS);
    await withClinic(this.prisma, clinicId, async (tx) => {
      await tx.telegramLinkToken.create({
        data: {
          clinicId,
          userId,
          tokenHash: hashTelegramLinkToken(raw),
          expiresAt,
        },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId: userId,
          action: "doctor_bot.link_token",
          entityType: "user",
          entityId: userId,
        },
      });
    });

    return {
      deepLink: `https://t.me/${username}?start=${raw}`,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async unlink(clinicId: string, userId: string): Promise<DoctorBotUnlinkResponse> {
    await withClinic(this.prisma, clinicId, async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (user && !canUnlinkSignInMethod(user, "telegram")) {
        throw new ForbiddenException("Oxirgi kirish usulini uzib bo‘lmaydi.");
      }
      await tx.user.update({
        where: { id: userId },
        data: { telegramUserId: null, telegramChatId: null },
      });
      await tx.clinic.update({
        where: { id: clinicId },
        data: { doctorTelegramChatId: null },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId: userId,
          action: "doctor_bot.unlink",
          entityType: "user",
          entityId: userId,
        },
      });
    });
    return { ok: true };
  }

  async acceptWebhook(body: unknown): Promise<{ ok: true }> {
    const updateId =
      body && typeof body === "object" && "update_id" in body && typeof body.update_id === "number"
        ? body.update_id
        : null;
    if (updateId === null) {
      throw new BadRequestException("Invalid Telegram update");
    }

    const claimed = await claimDoctorBotUpdate(updateId);
    if (!claimed) {
      return { ok: true };
    }

    try {
      await enqueueOrTimeout(body, updateId);
    } catch (error) {
      this.logger.warn(
        `Doctor bot queue unavailable; processing inline: ${
          error instanceof Error ? error.message : "unknown"
        }`,
      );
      await closeDoctorBotInboundQueue().catch(() => undefined);
      await handleDoctorBotUpdate({ prisma: this.prisma, update: body });
    }
    return { ok: true };
  }

  async sendTest(clinicId: string, userId: string): Promise<{ status: "sent" | "skipped" | "failed"; message: string }> {
    const user = await withClinic(this.prisma, clinicId, async (tx) => {
      const row = await tx.user.findFirst({ where: { id: userId, clinicId } });
      const clinic = await tx.clinic.findFirstOrThrow({ where: { id: clinicId } });
      return { row, clinic };
    });
    const chatId =
      user.row?.telegramChatId != null
        ? String(user.row.telegramChatId)
        : user.clinic.doctorTelegramChatId;
    const send = await sendDoctorTelegramMessage({
      token: doctorBotTokenFromEnv(),
      chatId,
      text: "ShifoAI test xabari. Shifokor boti ishlayapti.",
    });
    if (send.status === "sent") {
      return { status: "sent", message: "Test xabar yuborildi." };
    }
    if (send.status === "skipped") {
      return {
        status: "skipped",
        message: "Yuborilmadi: bot tokeni yoki Telegram chat ulanmagan.",
      };
    }
    return { status: "failed", message: "Test xabarni yuborib bo'lmadi." };
  }

  webAppUrl(): string {
    return webAppUrlFromEnv();
  }
}
