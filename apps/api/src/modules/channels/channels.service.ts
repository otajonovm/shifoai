import { randomBytes } from "node:crypto";
import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { defaultTelegramCapabilities, type ChannelCapabilities, type TelegramWebhookEvent } from "@shifoai/channels";
import { withClinic, type ClinicTransaction, type PrismaClient } from "@shifoai/db";
import {
  telegramLinkRequestSchema,
  type TelegramConnectTokenResponse,
  type TelegramConnection,
  type TelegramConnectionTest,
} from "@shifoai/schemas";
import { PRISMA } from "../../common/prisma.module.js";
import { readBotToken, readBusinessSnapshot, readTelegramUsername, telegramMethod } from "./telegram-bot.js";
import { TelegramConnectIndex } from "./telegram-connect-index.js";
import {
  DEMO_TELEGRAM_TEST_MESSAGE,
  TELEGRAM_CONNECT_TTL_MS,
  compactTelegramMeta,
  hashConnectToken,
  isRealBusinessId,
  readTelegramMeta,
  revokeHeld,
  telegramDeepLink,
  toTelegramConnection,
  type TelegramMeta,
} from "./telegram-state.js";

type ConnectionStatus = "active" | "disconnected" | "pending";

const HANDSHAKE_TEXT =
  "ShifoAI bog'landi. Endi Telegram → Sozlamalar → Telegram Business → Chatbotlar bo'limida shu botni qo'shing va javob berishga ruxsat bering.";

@Injectable()
export class ChannelsService {
  private readonly index: TelegramConnectIndex;
  private botCache: { until: number; configured: boolean; username: string | null } | null = null;

  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {
    this.index = new TelegramConnectIndex(prisma);
  }

  capabilities(): ChannelCapabilities {
    return defaultTelegramCapabilities;
  }

  async getStatus(clinicId: string): Promise<TelegramConnection> {
    const row = await this.loadPrimary(clinicId);
    const bot = await this.botProfile();
    return toTelegramConnection({
      row,
      botConfigured: bot.configured,
      botUsername: bot.username,
    });
  }

  async createConnectToken(clinicId: string, actorId: string): Promise<TelegramConnectTokenResponse> {
    const code = randomBytes(18).toString("base64url");
    const tokenHash = hashConnectToken(code);
    const expiresAt = new Date(Date.now() + TELEGRAM_CONNECT_TTL_MS).toISOString();
    let previousHash: string | undefined;

    await withClinic(this.prisma, clinicId, async (tx) => {
      await this.assertClinic(tx, clinicId);
      const row = await this.primaryRow(tx, clinicId);
      const meta = readTelegramMeta(row?.metadata);
      previousHash = meta.connectTokenHash;
      const next = compactTelegramMeta({
        ...meta,
        connectTokenHash: tokenHash,
        connectCode: code,
        connectExpiresAt: expiresAt,
      });
      await this.persist(tx, clinicId, {
        businessConnectionId: row?.businessConnectionId ?? null,
        status: row?.status ?? "pending",
        metadata: next,
        botUsername: row?.botUsername ?? null,
      });
      await this.audit(tx, clinicId, "doctor", actorId, "channel.telegram.connect_token", {
        expiresAt,
      });
    });

    if (previousHash && previousHash !== tokenHash) {
      await this.index.forgetToken(previousHash);
    }
    await this.index.rememberToken(tokenHash, clinicId, new Date(expiresAt));
    const bot = await this.botProfile();
    return {
      code,
      deepLink: telegramDeepLink(bot.username, code),
      expiresAt,
      botUsername: bot.username,
    };
  }

  async linkManual(
    clinicId: string,
    actorId: string,
    input: { businessConnectionId: string },
  ): Promise<TelegramConnection> {
    const businessConnectionId = telegramLinkRequestSchema.parse(input).businessConnectionId;
    let telegramUserId: string | undefined;
    await withClinic(this.prisma, clinicId, async (tx) => {
      await this.assertClinic(tx, clinicId);
      const row = await this.primaryRow(tx, clinicId);
      const meta = readTelegramMeta(row?.metadata);
      telegramUserId = meta.telegramUserId;
      const next = compactTelegramMeta({
        telegramUserId: meta.telegramUserId,
        telegramUsername: meta.telegramUsername,
        telegramDisplayName: meta.telegramDisplayName,
        handshakeAt: meta.handshakeAt,
        isEnabled: true,
        canReply: true,
        paused: false,
        lastSyncedAt: new Date().toISOString(),
      });
      await this.persist(tx, clinicId, {
        businessConnectionId,
        status: "active",
        metadata: next,
        botUsername: row?.botUsername ?? null,
      });
      await this.audit(tx, clinicId, "doctor", actorId, "channel.telegram.link", {
        businessConnectionSet: true,
      });
    });
    await this.index.rememberConnection(businessConnectionId, clinicId);
    if (telegramUserId) await this.index.rememberUser(telegramUserId, clinicId);
    return this.getStatus(clinicId);
  }

  async testConnection(clinicId: string): Promise<TelegramConnectionTest> {
    const token = readBotToken();
    const row = await this.loadPrimary(clinicId);
    const current = toTelegramConnection({
      row,
      botConfigured: Boolean(token),
      botUsername: null,
    });
    if (!token) {
      return {
        ok: false,
        mode: "demo",
        botUsername: null,
        businessConnectionOk: null,
        status: current.status,
        message: DEMO_TELEGRAM_TEST_MESSAGE,
      };
    }

    const me = await telegramMethod(fetch, token, "getMe");
    if (!me.ok) {
      return {
        ok: false,
        mode: "live",
        botUsername: null,
        businessConnectionOk: null,
        status: current.status,
        message: "Bot tokenini tekshirib bo'lmadi. Administrator tokenni yangilashi kerak.",
      };
    }
    const botUsername = readTelegramUsername(me.result);
    this.botCache = { until: Date.now() + 10 * 60 * 1000, configured: true, username: botUsername };

    const storedId = row && isRealBusinessId(row.businessConnectionId) ? row.businessConnectionId : null;
    if (!storedId) {
      return {
        ok: true,
        mode: "live",
        botUsername,
        businessConnectionOk: null,
        status: current.status,
        message: "Bot ishlayapti. Business ulanish hali bog'lanmagan.",
      };
    }

    const remote = await telegramMethod(fetch, token, "getBusinessConnection", {
      business_connection_id: storedId,
    });
    if (!remote.ok) {
      return {
        ok: false,
        mode: "live",
        botUsername,
        businessConnectionOk: false,
        status: current.status,
        message: "Business connection topilmadi. ID ni tekshiring yoki botni qayta ulang.",
      };
    }
    const snapshot = readBusinessSnapshot(remote.result);
    const meta = readTelegramMeta(row?.metadata);
    if (snapshot && !revokeHeld(meta)) {
      await this.writeBusinessState(clinicId, storedId, {
        userId: snapshot.userId ?? meta.telegramUserId ?? "",
        userName: snapshot.displayName,
        username: snapshot.username,
        isEnabled: snapshot.isEnabled,
        canReply: snapshot.canReply,
        botUsername,
      });
    }
    const status = await this.getStatus(clinicId);
    if (revokeHeld(meta)) {
      return {
        ok: false,
        mode: "live",
        botUsername,
        businessConnectionOk: Boolean(snapshot?.isEnabled && snapshot.canReply),
        status: "disconnected",
        message:
          "Telegram ulanishini ko'rdi, lekin kabinetda u uzilgan. Qayta ulash uchun yangi kod oling yoki qo'lda ulang.",
      };
    }
    if (!snapshot?.isEnabled || !snapshot.canReply) {
      return {
        ok: false,
        mode: "live",
        botUsername,
        businessConnectionOk: false,
        status: status.status,
        message: "Bot ulangan, lekin Telegram Business javob berishni to'xtatgan.",
      };
    }
    return {
      ok: true,
      mode: "live",
      botUsername,
      businessConnectionOk: true,
      status: status.status,
      message: "Telegram Business ulanishi tasdiqlandi.",
    };
  }

  async disconnect(clinicId: string, actorId: string): Promise<TelegramConnection> {
    let tokenHash: string | undefined;
    await withClinic(this.prisma, clinicId, async (tx) => {
      await this.assertClinic(tx, clinicId);
      const row = await this.primaryRow(tx, clinicId);
      if (!row) return;
      const meta = readTelegramMeta(row.metadata);
      tokenHash = meta.connectTokenHash;
      const next = compactTelegramMeta({
        telegramUserId: meta.telegramUserId,
        telegramUsername: meta.telegramUsername,
        telegramDisplayName: meta.telegramDisplayName,
        isEnabled: meta.isEnabled,
        canReply: meta.canReply,
        paused: true,
        revokedAt: new Date().toISOString(),
        lastSyncedAt: meta.lastSyncedAt,
      });
      await this.persist(tx, clinicId, {
        businessConnectionId: row.businessConnectionId,
        status: "disconnected",
        metadata: next,
        botUsername: row.botUsername,
      });
      await this.audit(tx, clinicId, "doctor", actorId, "channel.telegram.disconnect", {
        revoked: true,
      });
    });
    if (tokenHash) await this.index.forgetToken(tokenHash);
    return this.getStatus(clinicId);
  }

  async allowsAutomation(clinicId: string, businessConnectionId: string | null): Promise<boolean> {
    if (!businessConnectionId) return true;
    return withClinic(this.prisma, clinicId, async (tx) => {
      const rows = await tx.channelConnection.findMany({
        where: { clinicId, channel: "telegram_business", businessConnectionId },
      });
      if (rows.length === 0) return true;
      return rows.some((row) => row.status === "active");
    });
  }

  resolveClinicIdByBusinessConnection(businessConnectionId: string): Promise<string | null> {
    return this.index.clinicIdForBusinessConnection(businessConnectionId);
  }

  resolveClinicIdBySlug(clinicSlug: string): Promise<string | null> {
    return this.index.clinicIdForSlug(clinicSlug);
  }

  async resolveBusinessOwnerTelegramId(
    clinicId: string,
    businessConnectionId: string | null,
  ): Promise<string | null> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const rows = await tx.channelConnection.findMany({
        where: {
          clinicId,
          channel: "telegram_business",
          ...(businessConnectionId ? { businessConnectionId } : {}),
        },
        orderBy: { updatedAt: "desc" },
      });
      for (const row of rows) {
        const telegramUserId = readTelegramMeta(row.metadata).telegramUserId;
        if (telegramUserId) return telegramUserId;
      }
      const owner = await tx.user.findFirst({
        where: { clinicId, telegramUserId: { not: null } },
        select: { telegramUserId: true },
        orderBy: { createdAt: "asc" },
      });
      return owner?.telegramUserId != null ? String(owner.telegramUserId) : null;
    });
  }

  async applyTelegramWebhook(event: TelegramWebhookEvent, clinicSlug?: string): Promise<void> {
    if (event.kind === "start_connect") {
      await this.applyStartConnect(event);
      return;
    }
    if (event.kind === "business_connection") {
      await this.applyBusinessConnection(event, clinicSlug);
    }
  }

  private async applyStartConnect(
    event: Extract<TelegramWebhookEvent, { kind: "start_connect" }>,
  ): Promise<boolean> {
    const tokenHash = hashConnectToken(event.token);
    const clinicId = await this.index.clinicIdForToken(tokenHash);
    if (!clinicId) return false;
    let linked = false;
    await withClinic(this.prisma, clinicId, async (tx) => {
      const clinic = await tx.clinic.findUnique({ where: { id: clinicId }, select: { id: true } });
      if (!clinic) return;
      const row = await this.primaryRow(tx, clinicId);
      const meta = readTelegramMeta(row?.metadata);
      if (meta.connectTokenHash !== tokenHash) return;
      if (!meta.connectExpiresAt || Date.parse(meta.connectExpiresAt) <= Date.now()) return;
      const telegramAllows = meta.isEnabled !== false && meta.canReply !== false;
      const canResume = Boolean(row && isRealBusinessId(row.businessConnectionId) && telegramAllows);
      const next = compactTelegramMeta({
        telegramUserId: event.telegramUserId,
        telegramUsername: event.username ?? meta.telegramUsername,
        telegramDisplayName: event.userName ?? meta.telegramDisplayName,
        isEnabled: meta.isEnabled,
        canReply: meta.canReply,
        paused: canResume ? false : meta.paused,
        lastSyncedAt: meta.lastSyncedAt,
        handshakeAt: new Date().toISOString(),
      });
      await this.persist(tx, clinicId, {
        businessConnectionId: row?.businessConnectionId ?? null,
        status: canResume ? "active" : row?.status === "active" ? "disconnected" : (row?.status ?? "pending"),
        metadata: next,
        botUsername: row?.botUsername ?? null,
      });
      await this.audit(tx, clinicId, "system", "telegram", "channel.telegram.handshake", {
        linked: true,
      });
      linked = true;
    });
    if (!linked) return false;
    await this.index.forgetToken(tokenHash);
    await this.index.rememberUser(event.telegramUserId, clinicId);
    const resumed = await this.loadPrimary(clinicId);
    if (resumed && isRealBusinessId(resumed.businessConnectionId) && resumed.status === "active") {
      await this.index.rememberConnection(resumed.businessConnectionId, clinicId);
    }
    await this.notifyDoctorLinked(event.telegramUserId);
    return true;
  }

  private async applyBusinessConnection(
    event: Extract<TelegramWebhookEvent, { kind: "business_connection" }>,
    clinicSlug?: string,
  ): Promise<void> {
    const byId = await this.index.clinicIdForBusinessConnection(event.businessConnectionId);
    const byUser = byId ? null : await this.index.clinicIdForUser(event.userId);
    const bySlug = byId || byUser || !clinicSlug ? null : await this.index.clinicIdForSlug(clinicSlug);
    const clinicId = byId ?? byUser ?? bySlug;
    if (!clinicId) return;
    const saved = await this.writeBusinessState(clinicId, event.businessConnectionId, {
      userId: event.userId,
      userName: event.userName,
      username: event.username,
      isEnabled: event.isEnabled,
      canReply: event.canReply,
      botUsername: null,
    });
    if (!saved) return;
    await this.index.rememberUser(event.userId, clinicId);
    await this.index.rememberConnection(event.businessConnectionId, clinicId);
  }

  private async writeBusinessState(
    clinicId: string,
    businessConnectionId: string,
    event: {
      userId: string;
      userName: string | null;
      username: string | null;
      isEnabled: boolean;
      canReply: boolean;
      botUsername: string | null;
    },
  ): Promise<boolean> {
    let saved = false;
    await withClinic(this.prisma, clinicId, async (tx) => {
      const clinic = await tx.clinic.findUnique({ where: { id: clinicId }, select: { id: true } });
      if (!clinic) return;
      const row = await this.primaryRow(tx, clinicId);
      const meta = readTelegramMeta(row?.metadata);
      const held = revokeHeld(meta);
      const paused = !event.isEnabled || !event.canReply;
      const next: TelegramMeta = {
        telegramUserId: event.userId || meta.telegramUserId,
        telegramUsername: event.username ?? meta.telegramUsername,
        telegramDisplayName: event.userName ?? meta.telegramDisplayName,
        isEnabled: event.isEnabled,
        canReply: event.canReply,
        paused,
        lastSyncedAt: new Date().toISOString(),
        handshakeAt: meta.handshakeAt,
        connectTokenHash: meta.connectTokenHash,
        connectCode: meta.connectCode,
        connectExpiresAt: meta.connectExpiresAt,
        ...(held ? { revokedAt: meta.revokedAt } : {}),
      };
      await this.persist(tx, clinicId, {
        businessConnectionId,
        status: !held && !paused ? "active" : "disconnected",
        metadata: compactTelegramMeta(next),
        botUsername: event.botUsername ?? row?.botUsername ?? null,
      });
      await this.audit(tx, clinicId, "system", "telegram", "channel.telegram.business_connection", {
        enabled: event.isEnabled,
        canReply: event.canReply,
        paused,
        revoked: held,
      });
      saved = true;
    });
    return saved;
  }

  private async notifyDoctorLinked(telegramUserId: string): Promise<void> {
    const token = readBotToken();
    if (!token || !telegramUserId) return;
    await telegramMethod(fetch, token, "sendMessage", {
      chat_id: telegramUserId,
      text: HANDSHAKE_TEXT,
    });
  }

  private async botProfile(): Promise<{ configured: boolean; username: string | null }> {
    const now = Date.now();
    if (this.botCache && this.botCache.until > now) {
      return { configured: this.botCache.configured, username: this.botCache.username };
    }
    const token = readBotToken();
    if (!token) {
      this.botCache = { until: now + 10_000, configured: false, username: null };
      return { configured: false, username: null };
    }
    const me = await telegramMethod(fetch, token, "getMe");
    const username = me.ok ? readTelegramUsername(me.result) : null;
    this.botCache = {
      until: now + (me.ok ? 10 * 60 * 1000 : 30_000),
      configured: true,
      username,
    };
    return { configured: true, username };
  }

  private async loadPrimary(clinicId: string) {
    return withClinic(this.prisma, clinicId, async (tx) => {
      await this.assertClinic(tx, clinicId);
      return this.primaryRow(tx, clinicId);
    });
  }

  private async assertClinic(tx: ClinicTransaction, clinicId: string): Promise<void> {
    const clinic = await tx.clinic.findUnique({ where: { id: clinicId }, select: { id: true } });
    if (!clinic) throw new NotFoundException();
  }

  private async primaryRow(tx: ClinicTransaction, clinicId: string) {
    const rows = await tx.channelConnection.findMany({
      where: { clinicId, channel: "telegram_business" },
      orderBy: { updatedAt: "desc" },
    });
    return rows[0] ?? null;
  }

  private async persist(
    tx: ClinicTransaction,
    clinicId: string,
    next: {
      businessConnectionId: string | null;
      status: ConnectionStatus;
      metadata: Record<string, string | boolean>;
      botUsername: string | null;
    },
  ): Promise<void> {
    const rows = await tx.channelConnection.findMany({
      where: { clinicId, channel: "telegram_business" },
      orderBy: { updatedAt: "desc" },
    });
    const primary =
      (next.businessConnectionId
        ? rows.find((row) => row.businessConnectionId === next.businessConnectionId)
        : undefined) ?? rows[0];
    for (const extra of rows) {
      if (primary && extra.id !== primary.id) {
        await tx.channelConnection.delete({ where: { id: extra.id } });
      }
    }
    if (!primary) {
      await tx.channelConnection.create({
        data: {
          clinicId,
          channel: "telegram_business",
          businessConnectionId: next.businessConnectionId,
          botUsername: next.botUsername,
          status: next.status,
          metadata: next.metadata,
        },
      });
      return;
    }
    await tx.channelConnection.update({
      where: { id: primary.id },
      data: {
        businessConnectionId: next.businessConnectionId,
        botUsername: next.botUsername,
        status: next.status,
        metadata: next.metadata,
      },
    });
  }

  private async audit(
    tx: ClinicTransaction,
    clinicId: string,
    actorType: "doctor" | "system",
    actorId: string,
    action: string,
    metadata: Record<string, string | boolean>,
  ): Promise<void> {
    await tx.auditLog.create({
      data: {
        clinicId,
        actorType,
        actorId,
        action,
        entityType: "channel_connection",
        entityId: clinicId,
        metadata,
      },
    });
  }
}
