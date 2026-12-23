import { createHash, randomBytes } from "node:crypto";

export const DOCTOR_BOT_LINK_TTL_MS = 15 * 60 * 1000;
export const DOCTOR_BOT_LINK_TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;

export interface TelegramLinkIssue {
  token: string;
  expiresAt: Date;
}

export interface TelegramLinkTokenIssuer {
  issue(input: { userId: string; clinicId: string }): Promise<TelegramLinkIssue>;
  consume(input: { token: string; telegramUserId: string }): Promise<void>;
}

export function generateDoctorBotLinkToken(): string {
  return randomBytes(24).toString("base64url");
}

export function hashDoctorBotLinkToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isWellFormedDoctorBotLinkToken(token: string): boolean {
  return DOCTOR_BOT_LINK_TOKEN_PATTERN.test(token);
}

export function isDoctorBotLinkTokenExpired(expiresAt: Date, now = new Date()): boolean {
  return expiresAt.getTime() <= now.getTime();
}

export function doctorBotDeepLink(botUsername: string | null, token: string): string | null {
  if (!botUsername || !isWellFormedDoctorBotLinkToken(token)) return null;
  return `https://t.me/${botUsername}?start=${token}`;
}
