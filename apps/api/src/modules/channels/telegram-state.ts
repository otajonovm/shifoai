import { createHash } from "node:crypto";
import type { TelegramConnection, TelegramConnectionStatus } from "@shifoai/schemas";

export const TELEGRAM_CONNECT_TTL_MS = 15 * 60 * 1000;
export const DEMO_TELEGRAM_CLINIC_ID = "clinic01nur";
export const TELEGRAM_WEBHOOK_PATH = "/webhooks/telegram";

export const DEMO_TELEGRAM_TEST_MESSAGE =
  "Telegram bot token sozlanmagan. Demo rejimida ulanishni tekshirib bo'lmaydi.";

export interface TelegramMeta {
  telegramUserId?: string;
  telegramUsername?: string;
  telegramDisplayName?: string;
  isEnabled?: boolean;
  canReply?: boolean;
  paused?: boolean;
  lastSyncedAt?: string;
  connectTokenHash?: string;
  connectCode?: string;
  connectExpiresAt?: string;
  handshakeAt?: string;
  revokedAt?: string;
}

export function hashConnectToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isRealBusinessId(id: string | null | undefined): id is string {
  return Boolean(id && !id.startsWith("pending_"));
}

export function maskBusinessConnectionId(id: string): string {
  return `••••${id.slice(-4)}`;
}

export function readTelegramMeta(value: unknown): TelegramMeta {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const raw = value as Record<string, unknown>;
  const text = (key: string): string | undefined => {
    const item = raw[key];
    return typeof item === "string" && item.length > 0 ? item : undefined;
  };
  const flag = (key: string): boolean | undefined => {
    const item = raw[key];
    return typeof item === "boolean" ? item : undefined;
  };
  return {
    telegramUserId: text("telegramUserId"),
    telegramUsername: text("telegramUsername"),
    telegramDisplayName: text("telegramDisplayName"),
    isEnabled: flag("isEnabled"),
    canReply: flag("canReply"),
    paused: flag("paused"),
    lastSyncedAt: text("lastSyncedAt"),
    connectTokenHash: text("connectTokenHash"),
    connectCode: text("connectCode"),
    connectExpiresAt: text("connectExpiresAt"),
    handshakeAt: text("handshakeAt"),
    revokedAt: text("revokedAt"),
  };
}

export function compactTelegramMeta(meta: TelegramMeta): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (typeof value === "boolean" || (typeof value === "string" && value.length > 0)) {
      out[key] = value;
    }
  }
  return out;
}

export function revokeHeld(meta: TelegramMeta): boolean {
  if (!meta.revokedAt) return false;
  if (meta.handshakeAt && meta.handshakeAt > meta.revokedAt) return false;
  return true;
}

export function isDoctorLinked(meta: TelegramMeta): boolean {
  if (!meta.telegramUserId) return false;
  return !revokeHeld(meta);
}

export function telegramPublicStatus(
  row: { status: string; businessConnectionId: string | null; metadata: unknown } | null,
): TelegramConnectionStatus {
  if (!row || !isRealBusinessId(row.businessConnectionId)) return "disconnected";
  const meta = readTelegramMeta(row.metadata);
  if (revokeHeld(meta)) return "disconnected";
  const paused =
    meta.paused === true ||
    meta.isEnabled === false ||
    meta.canReply === false ||
    row.status !== "active";
  return paused ? "disabled" : "connected";
}

export function usableBotUsername(value: string | null | undefined): string | null {
  if (!value) return null;
  const username = value.replace(/^@/, "");
  return /^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(username) ? username : null;
}

export function telegramDeepLink(botUsername: string | null, code: string): string | null {
  const username = usableBotUsername(botUsername);
  if (!username) return null;
  return `https://t.me/${username}?start=connect_${code}`;
}

export function telegramWebhookInfo(env: NodeJS.ProcessEnv = process.env): {
  webhookPath: string;
  webhookUrl: string | null;
} {
  const webhookPath = TELEGRAM_WEBHOOK_PATH;
  const explicit = env["PUBLIC_API_URL"]?.trim() || env["API_PUBLIC_URL"]?.trim();
  if (explicit) {
    try {
      const base = explicit.endsWith("/") ? explicit : `${explicit}/`;
      return { webhookPath, webhookUrl: new URL(webhookPath, base).toString() };
    } catch {
      return { webhookPath, webhookUrl: null };
    }
  }
  if (env["NODE_ENV"] === "production") return { webhookPath, webhookUrl: null };
  const port = env["API_PORT"]?.trim() || "4000";
  return { webhookPath, webhookUrl: `http://localhost:${port}${webhookPath}` };
}

export function toTelegramConnection(input: {
  row: {
    status: string;
    businessConnectionId: string | null;
    botUsername?: string | null;
    metadata: unknown;
  } | null;
  botConfigured: boolean;
  botUsername: string | null;
  now?: number;
}): TelegramConnection {
  const meta = readTelegramMeta(input.row?.metadata);
  const status = telegramPublicStatus(input.row);
  const visible = status === "connected" || status === "disabled";
  const businessId = visible && input.row && isRealBusinessId(input.row.businessConnectionId)
    ? input.row.businessConnectionId
    : null;
  const botUsername = usableBotUsername(input.botUsername) ?? usableBotUsername(input.row?.botUsername);
  const now = input.now ?? Date.now();
  const pending =
    meta.connectCode && meta.connectExpiresAt && Date.parse(meta.connectExpiresAt) > now
      ? {
          code: meta.connectCode,
          expiresAt: meta.connectExpiresAt,
          deepLink: telegramDeepLink(botUsername, meta.connectCode),
        }
      : null;
  const doctorLinked = isDoctorLinked(meta);
  return {
    status,
    businessConnectionId: businessId,
    businessConnectionSummary: businessId ? maskBusinessConnectionId(businessId) : null,
    botConfigured: input.botConfigured,
    botUsername,
    ...telegramWebhookInfo(),
    account:
      doctorLinked && meta.telegramUserId
        ? {
            telegramUserId: meta.telegramUserId,
            username: meta.telegramUsername ?? null,
            displayName: meta.telegramDisplayName ?? null,
          }
        : null,
    isEnabled: visible ? meta.isEnabled !== false : null,
    canReply: visible ? meta.canReply !== false : null,
    lastSyncedAt: visible ? meta.lastSyncedAt ?? null : null,
    doctorLinked,
    pendingLink: pending,
  };
}
