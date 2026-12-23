/** Prefer DOCTOR_BOT_TOKEN; accept TELEGRAM_DOCTOR_BOT_TOKEN as alias. */
export function doctorBotTokenFromEnv(env: NodeJS.ProcessEnv = process.env): string | null {
  const primary = env["DOCTOR_BOT_TOKEN"]?.trim();
  if (primary) return primary;
  const alias = env["TELEGRAM_DOCTOR_BOT_TOKEN"]?.trim();
  return alias && alias.length > 0 ? alias : null;
}

export function doctorBotUsernameFromEnv(env: NodeJS.ProcessEnv = process.env): string | null {
  const username = env["DOCTOR_BOT_USERNAME"]?.trim().replace(/^@/, "");
  return username && username.length > 0 ? username : null;
}

export function doctorBotWebhookSecretFromEnv(env: NodeJS.ProcessEnv = process.env): string | null {
  const secret = env["DOCTOR_BOT_WEBHOOK_SECRET"]?.trim();
  return secret && secret.length > 0 ? secret : null;
}

export function webAppUrlFromEnv(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = env["WEB_APP_URL"]?.trim() || env["FRONTEND_URL"]?.trim() || "";
  if (!raw) return null;
  return raw.replace(/\/$/, "");
}

export type DoctorMiniAppTab = "today" | "calendar" | "chats" | "patients" | "settings";

export function doctorMiniAppUrl(
  webAppUrl: string,
  tab?: DoctorMiniAppTab,
): string {
  const base = `${webAppUrl.replace(/\/$/, "")}/tg`;
  return tab ? `${base}?tab=${tab}` : base;
}

export type DoctorTelegramInlineButton = {
  text: string;
  web_app?: { url: string };
  url?: string;
};

export type DoctorTelegramReplyMarkup = {
  inline_keyboard: DoctorTelegramInlineButton[][];
};

export function doctorMiniAppReplyMarkup(
  webAppUrl: string | null | undefined,
  tab?: DoctorMiniAppTab,
  label = "ShifoAI’ni ochish",
): DoctorTelegramReplyMarkup | undefined {
  const origin = webAppUrl?.trim();
  if (!origin) return undefined;
  return {
    inline_keyboard: [
      [
        {
          text: label,
          web_app: { url: doctorMiniAppUrl(origin, tab) },
        },
      ],
    ],
  };
}

export function doctorAlertMiniAppTab(
  eventType: "NEW_AI_BOOKING" | "HANDOFF_REQUESTED" | "EMERGENCY_103",
): DoctorMiniAppTab {
  if (eventType === "NEW_AI_BOOKING") return "today";
  return "chats";
}

export type DoctorTelegramSendResult =
  | { status: "sent" }
  | { status: "skipped"; reason: string }
  | { status: "failed"; reason: string };

let cachedUsername: { value: string; until: number } | null = null;

export async function resolveDoctorBotUsername(params: {
  token?: string | null;
  env?: NodeJS.ProcessEnv;
  fetchFn?: typeof fetch;
  now?: number;
}): Promise<string | null> {
  const env = params.env ?? process.env;
  const fromEnv = doctorBotUsernameFromEnv(env);
  if (fromEnv) return fromEnv;
  const token = (params.token ?? doctorBotTokenFromEnv(env))?.trim() ?? "";
  if (!token) return null;
  const now = params.now ?? Date.now();
  if (cachedUsername && cachedUsername.until > now) {
    return cachedUsername.value;
  }
  const fetchFn = params.fetchFn ?? fetch;
  try {
    const response = await fetchFn(
      `https://api.telegram.org/bot${encodeURIComponent(token)}/getMe`,
      { method: "GET", signal: AbortSignal.timeout(4_000) },
    );
    const payload = (await response.json()) as {
      ok?: boolean;
      result?: { username?: unknown };
    };
    const username =
      payload.ok === true && typeof payload.result?.username === "string"
        ? payload.result.username.replace(/^@/, "")
        : "";
    if (!username) return null;
    cachedUsername = { value: username, until: now + 10 * 60 * 1000 };
    return username;
  } catch {
    return null;
  }
}

export function resetDoctorBotUsernameCache(): void {
  cachedUsername = null;
}

export async function sendDoctorTelegramMessage(params: {
  token: string | null | undefined;
  chatId: string | null | undefined;
  text: string;
  replyMarkup?: DoctorTelegramReplyMarkup;
  fetchFn?: typeof fetch;
}): Promise<DoctorTelegramSendResult> {
  const token = params.token?.trim() ?? "";
  const chatId = params.chatId?.trim() ?? "";
  if (!token || !chatId) {
    return {
      status: "skipped",
      reason: !token ? "DOCTOR_BOT_TOKEN not configured" : "doctorTelegramChatId not configured",
    };
  }

  const fetchFn = params.fetchFn ?? fetch;
  try {
    const response = await fetchFn(
      `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: params.text,
          disable_web_page_preview: true,
          ...(params.replyMarkup ? { reply_markup: params.replyMarkup } : {}),
        }),
      },
    );
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      return {
        status: "failed",
        reason: `Telegram HTTP ${response.status}${body ? `: ${body.slice(0, 200)}` : ""}`,
      };
    }
    return { status: "sent" };
  } catch (error) {
    return {
      status: "failed",
      reason: error instanceof Error ? error.message : "Telegram send failed",
    };
  }
}

export async function setupDoctorBotWebhook(params: {
  token: string;
  webhookUrl: string;
  secretToken?: string | null;
  webAppUrl?: string | null;
  fetchFn?: typeof fetch;
}): Promise<{ webhook: boolean; menuButton: boolean }> {
  const fetchFn = params.fetchFn ?? fetch;
  const webhookBody: Record<string, unknown> = {
    url: params.webhookUrl,
    allowed_updates: ["message"],
  };
  if (params.secretToken) {
    webhookBody["secret_token"] = params.secretToken;
  }
  const webhook = await telegramBotMethod(fetchFn, params.token, "setWebhook", webhookBody);
  let menuButton = false;
  const webAppUrl = params.webAppUrl?.trim();
  if (webAppUrl) {
    menuButton = await telegramBotMethod(fetchFn, params.token, "setChatMenuButton", {
      menu_button: {
        type: "web_app",
        text: "ShifoAI",
        web_app: { url: doctorMiniAppUrl(webAppUrl) },
      },
    });
  }
  return { webhook, menuButton };
}

async function telegramBotMethod(
  fetchFn: typeof fetch,
  token: string,
  method: string,
  body: Record<string, unknown>,
): Promise<boolean> {
  try {
    const response = await fetchFn(
      `https://api.telegram.org/bot${encodeURIComponent(token)}/${method}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8_000),
      },
    );
    const payload = (await response.json()) as { ok?: boolean };
    return response.ok && payload.ok === true;
  } catch {
    return false;
  }
}
