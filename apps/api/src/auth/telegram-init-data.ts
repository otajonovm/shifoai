import { createHmac, timingSafeEqual } from "node:crypto";
import { TELEGRAM_INIT_DATA_MAX_AGE_SECONDS } from "@shifoai/schemas";

export interface TelegramInitUser {
  id: number;
}

export class TelegramInitDataError extends Error {
  readonly statusCode: 401 | 403;

  constructor(statusCode: 401 | 403, message: string) {
    super(message);
    this.name = "TelegramInitDataError";
    this.statusCode = statusCode;
  }
}

export function verifyTelegramInitData(
  initData: string,
  botToken: string,
  nowSeconds = Math.floor(Date.now() / 1000),
  maxAgeSeconds = TELEGRAM_INIT_DATA_MAX_AGE_SECONDS,
): TelegramInitUser {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) {
    throw new TelegramInitDataError(401, "Missing initData hash");
  }
  params.delete("hash");
  const dataCheckString = [...params.entries()]
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = createHmac("sha256", secret).update(dataCheckString).digest("hex");
  const provided = hash.toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(provided)) {
    throw new TelegramInitDataError(401, "Invalid initData hash");
  }
  const expectedBuffer = Buffer.from(expected, "hex");
  const providedBuffer = Buffer.from(provided, "hex");
  if (
    expectedBuffer.length !== providedBuffer.length ||
    !timingSafeEqual(expectedBuffer, providedBuffer)
  ) {
    throw new TelegramInitDataError(401, "Invalid initData hash");
  }

  const authDateRaw = params.get("auth_date");
  if (!authDateRaw || !/^\d+$/.test(authDateRaw)) {
    throw new TelegramInitDataError(401, "Invalid initData auth date");
  }
  const authDate = Number(authDateRaw);
  const age = nowSeconds - authDate;
  if (age > maxAgeSeconds || authDate > nowSeconds + 30) {
    throw new TelegramInitDataError(401, "initData expired");
  }

  const userRaw = params.get("user");
  if (!userRaw) {
    throw new TelegramInitDataError(401, "Missing initData user");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(userRaw);
  } catch {
    throw new TelegramInitDataError(401, "Invalid initData user");
  }
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("id" in parsed) ||
    typeof parsed.id !== "number" ||
    !Number.isInteger(parsed.id)
  ) {
    throw new TelegramInitDataError(401, "Invalid initData user");
  }
  return { id: parsed.id };
}

export function assertTelegramUserLink(
  telegramUserId: number,
  linkedTelegramUserId: string | bigint | null,
): void {
  if (linkedTelegramUserId === null || String(linkedTelegramUserId) !== String(telegramUserId)) {
    throw new TelegramInitDataError(403, "Telegram account is not linked");
  }
}
