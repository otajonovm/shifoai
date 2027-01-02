import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { TELEGRAM_LOGIN_MAX_AGE_SECONDS } from "@shifoai/schemas";

export class TelegramLoginWidgetError extends Error {
  readonly statusCode: 401;

  constructor(message: string) {
    super(message);
    this.name = "TelegramLoginWidgetError";
    this.statusCode = 401;
  }
}

export interface TelegramLoginWidgetPayload {
  id: number | string;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: number | string;
  hash: string;
}

function fieldValue(value: string | number | undefined): string | null {
  if (value === undefined) return null;
  return String(value);
}

export function telegramLoginDataCheckString(payload: TelegramLoginWidgetPayload): string {
  const entries: Array<[string, string]> = [];
  const record: Record<string, string | number | undefined> = {
    auth_date: payload.auth_date,
    first_name: payload.first_name,
    id: payload.id,
    last_name: payload.last_name,
    photo_url: payload.photo_url,
    username: payload.username,
  };
  for (const [key, raw] of Object.entries(record)) {
    const value = fieldValue(raw);
    if (value !== null) {
      entries.push([key, value]);
    }
  }
  return entries
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
}

export function verifyTelegramLoginWidget(
  payload: TelegramLoginWidgetPayload,
  botToken: string,
  nowSeconds = Math.floor(Date.now() / 1000),
  maxAgeSeconds = TELEGRAM_LOGIN_MAX_AGE_SECONDS,
): { id: number } {
  const provided = payload.hash.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(provided)) {
    throw new TelegramLoginWidgetError("Invalid Telegram login hash");
  }
  const secret = createHash("sha256").update(botToken).digest();
  const expected = createHmac("sha256", secret)
    .update(telegramLoginDataCheckString(payload))
    .digest("hex");
  const expectedBuffer = Buffer.from(expected, "hex");
  const providedBuffer = Buffer.from(provided, "hex");
  if (
    expectedBuffer.length !== providedBuffer.length ||
    !timingSafeEqual(expectedBuffer, providedBuffer)
  ) {
    throw new TelegramLoginWidgetError("Invalid Telegram login hash");
  }

  const authDate = Number(payload.auth_date);
  if (!Number.isInteger(authDate) || authDate <= 0) {
    throw new TelegramLoginWidgetError("Invalid Telegram login auth date");
  }
  const age = nowSeconds - authDate;
  if (age > maxAgeSeconds || authDate > nowSeconds + 30) {
    throw new TelegramLoginWidgetError("Telegram login expired");
  }

  const id = Number(payload.id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new TelegramLoginWidgetError("Invalid Telegram login user");
  }
  return { id };
}
