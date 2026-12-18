import { readBusinessConnectionFlags } from "@shifoai/channels";

export function readBotToken(env: NodeJS.ProcessEnv = process.env): string {
  return env["TELEGRAM_BOT_TOKEN"]?.trim() || env["TELEGRAM_BUSINESS_BOT_TOKEN"]?.trim() || "";
}

export function readTelegramUsername(result: unknown): string | null {
  if (!result || typeof result !== "object") return null;
  const username = (result as { username?: unknown }).username;
  return typeof username === "string" && username.length > 0 ? username.replace(/^@/, "") : null;
}

export interface TelegramBusinessSnapshot {
  isEnabled: boolean;
  canReply: boolean;
  userId: string | null;
  displayName: string | null;
  username: string | null;
}

export function readBusinessSnapshot(result: unknown): TelegramBusinessSnapshot | null {
  if (!result || typeof result !== "object") return null;
  const row = result as {
    user?: { id?: unknown; first_name?: unknown; last_name?: unknown; username?: unknown };
  };
  const user = row.user;
  const userId = typeof user?.id === "number" || typeof user?.id === "string" ? String(user.id) : null;
  const first = typeof user?.first_name === "string" ? user.first_name : "";
  const last = typeof user?.last_name === "string" ? user.last_name : "";
  const username = typeof user?.username === "string" ? user.username : null;
  const display = [first, last].filter(Boolean).join(" ");
  const flags = readBusinessConnectionFlags(result);
  return {
    isEnabled: flags.isEnabled,
    canReply: flags.canReply,
    userId,
    displayName: display || username,
    username,
  };
}

/** Calls Telegram without including the bot token in thrown errors. */
export async function telegramMethod(
  fetchFn: typeof fetch,
  token: string,
  method: string,
  body?: Record<string, unknown>,
): Promise<{ ok: true; result: unknown } | { ok: false }> {
  if (!token) return { ok: false };
  try {
    const response = await fetchFn(`https://api.telegram.org/bot${token}/${method}`, {
      method: body ? "POST" : "GET",
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(4_000),
    });
    const payload = (await response.json()) as { ok?: boolean; result?: unknown };
    if (!response.ok || payload.ok !== true) return { ok: false };
    return { ok: true, result: payload.result };
  } catch {
    return { ok: false };
  }
}
