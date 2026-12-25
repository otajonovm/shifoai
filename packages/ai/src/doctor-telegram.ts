/** Prefer DOCTOR_BOT_TOKEN; accept TELEGRAM_DOCTOR_BOT_TOKEN as alias. */
export function doctorBotTokenFromEnv(env: NodeJS.ProcessEnv = process.env): string | null {
  const primary = env["DOCTOR_BOT_TOKEN"]?.trim();
  if (primary) return primary;
  const alias = env["TELEGRAM_DOCTOR_BOT_TOKEN"]?.trim();
  return alias && alias.length > 0 ? alias : null;
}

export function doctorBotWebhookSecretFromEnv(env: NodeJS.ProcessEnv = process.env): string | null {
  const value = env["DOCTOR_BOT_WEBHOOK_SECRET"]?.trim();
  return value && value.length > 0 ? value : null;
}

export function doctorBotUsernameFromEnv(env: NodeJS.ProcessEnv = process.env): string | null {
  const value = env["DOCTOR_BOT_USERNAME"]?.trim().replace(/^@/, "");
  return value && value.length > 0 ? value : null;
}

export function webAppUrlFromEnv(env: NodeJS.ProcessEnv = process.env): string {
  const value = env["WEB_APP_URL"]?.trim() || env["FRONTEND_URL"]?.trim() || env["WEB_ORIGIN"]?.trim();
  return (value && value.length > 0 ? value : "http://localhost:3000").replace(/\/$/, "");
}

export type DoctorTelegramSendResult =
  | { status: "sent" }
  | { status: "skipped"; reason: string }
  | { status: "failed"; reason: string };

export type TelegramInlineKeyboardButton =
  | { text: string; url: string }
  | { text: string; callback_data: string }
  | { text: string; web_app: { url: string } };

export interface TelegramInlineKeyboardMarkup {
  inline_keyboard: TelegramInlineKeyboardButton[][];
}

export interface TelegramReplyMarkup {
  inline_keyboard?: TelegramInlineKeyboardButton[][];
}

let cachedBotUsername: string | null = null;

export function resetDoctorBotUsernameCache(): void {
  cachedBotUsername = null;
}

async function telegramApi(
  token: string,
  method: string,
  body: Record<string, unknown>,
  fetchFn: typeof fetch,
): Promise<{ ok: boolean; status: number; json: unknown; text: string }> {
  const response = await fetchFn(
    `https://api.telegram.org/bot${encodeURIComponent(token)}/${method}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
  );
  const text = await response.text().catch(() => "");
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { ok: response.ok, status: response.status, json, text };
}

export async function sendDoctorTelegramMessage(params: {
  token: string | null | undefined;
  chatId: string | null | undefined;
  text: string;
  replyMarkup?: TelegramReplyMarkup | null;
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
    const payload: Record<string, unknown> = {
      chat_id: chatId,
      text: params.text,
      disable_web_page_preview: true,
    };
    if (params.replyMarkup) {
      payload["reply_markup"] = params.replyMarkup;
    }
    const response = await telegramApi(token, "sendMessage", payload, fetchFn);
    if (!response.ok) {
      logTelegramFailure("sendMessage", response.status, response.json);
      return {
        status: "failed",
        reason: `Telegram HTTP ${response.status}${response.text ? `: ${response.text.slice(0, 200)}` : ""}`,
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

function logTelegramFailure(method: string, status: number, json: unknown): void {
  const description =
    json &&
    typeof json === "object" &&
    json !== null &&
    "description" in json &&
    typeof (json as { description?: unknown }).description === "string"
      ? (json as { description: string }).description.slice(0, 180)
      : undefined;
  console.warn("[doctor-bot] telegram request failed", {
    method,
    status,
    ...(description ? { description } : {}),
  });
}

export async function answerDoctorCallbackQuery(params: {
  token: string | null | undefined;
  callbackQueryId: string;
  text?: string;
  fetchFn?: typeof fetch;
}): Promise<DoctorTelegramSendResult> {
  const token = params.token?.trim() ?? "";
  if (!token) {
    return { status: "skipped", reason: "DOCTOR_BOT_TOKEN not configured" };
  }
  const fetchFn = params.fetchFn ?? fetch;
  try {
    const response = await telegramApi(
      token,
      "answerCallbackQuery",
      {
        callback_query_id: params.callbackQueryId,
        ...(params.text ? { text: params.text } : {}),
      },
      fetchFn,
    );
    if (!response.ok) {
      logTelegramFailure("answerCallbackQuery", response.status, response.json);
      return {
        status: "failed",
        reason: `Telegram HTTP ${response.status}${response.text ? `: ${response.text.slice(0, 200)}` : ""}`,
      };
    }
    return { status: "sent" };
  } catch (error) {
    return {
      status: "failed",
      reason: error instanceof Error ? error.message : "Telegram callback failed",
    };
  }
}

export async function editDoctorTelegramMessage(params: {
  token: string | null | undefined;
  chatId: string | null | undefined;
  messageId: number;
  text: string;
  replyMarkup?: TelegramReplyMarkup | null;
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
    const payload: Record<string, unknown> = {
      chat_id: chatId,
      message_id: params.messageId,
      text: params.text,
      disable_web_page_preview: true,
    };
    if (params.replyMarkup) {
      payload["reply_markup"] = params.replyMarkup;
    }
    const response = await telegramApi(token, "editMessageText", payload, fetchFn);
    if (!response.ok) {
      logTelegramFailure("editMessageText", response.status, response.json);
      return {
        status: "failed",
        reason: `Telegram HTTP ${response.status}${response.text ? `: ${response.text.slice(0, 200)}` : ""}`,
      };
    }
    return { status: "sent" };
  } catch (error) {
    return {
      status: "failed",
      reason: error instanceof Error ? error.message : "Telegram edit failed",
    };
  }
}

export async function setDoctorChatMenuButton(params: {
  token: string | null | undefined;
  chatId?: string | null;
  webAppUrl: string;
  fetchFn?: typeof fetch;
}): Promise<DoctorTelegramSendResult> {
  const token = params.token?.trim() ?? "";
  if (!token) {
    return { status: "skipped", reason: "DOCTOR_BOT_TOKEN not configured" };
  }
  const fetchFn = params.fetchFn ?? fetch;
  try {
    const payload: Record<string, unknown> = {
      menu_button: {
        type: "web_app",
        text: "ShifoAI",
        web_app: { url: params.webAppUrl },
      },
    };
    if (params.chatId?.trim()) {
      payload["chat_id"] = params.chatId.trim();
    }
    const response = await telegramApi(token, "setChatMenuButton", payload, fetchFn);
    if (!response.ok) {
      logTelegramFailure("setChatMenuButton", response.status, response.json);
      return {
        status: "failed",
        reason: `Telegram HTTP ${response.status}${response.text ? `: ${response.text.slice(0, 200)}` : ""}`,
      };
    }
    return { status: "sent" };
  } catch (error) {
    return {
      status: "failed",
      reason: error instanceof Error ? error.message : "Telegram menu button failed",
    };
  }
}

export async function sendDoctorChatAction(params: {
  token: string | null | undefined;
  chatId: string | null | undefined;
  action?: "typing";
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
    const response = await telegramApi(
      token,
      "sendChatAction",
      { chat_id: chatId, action: params.action ?? "typing" },
      fetchFn,
    );
    if (!response.ok) {
      logTelegramFailure("sendChatAction", response.status, response.json);
      return {
        status: "failed",
        reason: `Telegram HTTP ${response.status}`,
      };
    }
    return { status: "sent" };
  } catch (error) {
    return {
      status: "failed",
      reason: error instanceof Error ? error.message : "Telegram chat action failed",
    };
  }
}

export interface DoctorTelegramFile {
  filePath: string;
  fileSize: number | null;
}

export async function getDoctorTelegramFile(params: {
  token: string | null | undefined;
  fileId: string;
  fetchFn?: typeof fetch;
}): Promise<DoctorTelegramFile | null> {
  const token = params.token?.trim() ?? "";
  if (!token || !params.fileId.trim()) return null;
  const fetchFn = params.fetchFn ?? fetch;
  try {
    const response = await telegramApi(token, "getFile", { file_id: params.fileId }, fetchFn);
    if (!response.ok) {
      logTelegramFailure("getFile", response.status, response.json);
      return null;
    }
    const result =
      response.json &&
      typeof response.json === "object" &&
      response.json !== null &&
      "result" in response.json
        ? (response.json as { result?: { file_path?: unknown; file_size?: unknown } }).result
        : undefined;
    const filePath = typeof result?.file_path === "string" ? result.file_path : "";
    if (!filePath) return null;
    return {
      filePath,
      fileSize: typeof result?.file_size === "number" ? result.file_size : null,
    };
  } catch {
    return null;
  }
}

export async function downloadDoctorTelegramFile(params: {
  token: string | null | undefined;
  filePath: string;
  fetchFn?: typeof fetch;
}): Promise<Uint8Array | null> {
  const token = params.token?.trim() ?? "";
  const filePath = params.filePath.replace(/^\/+/, "");
  if (!token || !filePath) return null;
  const fetchFn = params.fetchFn ?? fetch;
  try {
    const response = await fetchFn(
      `https://api.telegram.org/file/bot${encodeURIComponent(token)}/${filePath}`,
    );
    if (!response.ok) {
      logTelegramFailure("downloadFile", response.status, null);
      return null;
    }
    const buffer = new Uint8Array(await response.arrayBuffer());
    return buffer;
  } catch {
    return null;
  }
}

export function doctorConfirmKeyboard(pendingId: string, language: "uz" | "ru" = "uz"): TelegramInlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [
        {
          text: language === "ru" ? "✅ Подтвердить" : "✅ Tasdiqlash",
          callback_data: `v1:pend:${pendingId}:ok`,
        },
        {
          text: language === "ru" ? "❌ Отмена" : "❌ Bekor qilish",
          callback_data: `v1:pend:${pendingId}:no`,
        },
      ],
    ],
  };
}

export async function resolveDoctorBotUsername(params: {
  token: string | null | undefined;
  env?: NodeJS.ProcessEnv;
  fetchFn?: typeof fetch;
}): Promise<string | null> {
  const fromEnv = doctorBotUsernameFromEnv(params.env ?? process.env);
  if (fromEnv) return fromEnv;
  if (cachedBotUsername) return cachedBotUsername;
  const token = params.token?.trim() ?? "";
  if (!token) return null;
  const fetchFn = params.fetchFn ?? fetch;
  try {
    const response = await telegramApi(token, "getMe", {}, fetchFn);
    const username =
      response.json &&
      typeof response.json === "object" &&
      response.json !== null &&
      "result" in response.json &&
      typeof (response.json as { result?: { username?: unknown } }).result?.username === "string"
        ? (response.json as { result: { username: string } }).result.username
        : null;
    if (username) {
      cachedBotUsername = username;
      return username;
    }
    return null;
  } catch {
    return null;
  }
}

export function miniAppUrl(webAppUrl: string, path = "/"): string {
  const base = webAppUrl.replace(/\/$/, "");
  if (!path || path === "/") return `${base}/`;
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export function doctorMiniAppKeyboard(webAppUrl: string, path = "/"): TelegramInlineKeyboardMarkup {
  return {
    inline_keyboard: [[{ text: "ShifoAI ni ochish", web_app: { url: miniAppUrl(webAppUrl, path) } }]],
  };
}

export function doctorReportsKeyboard(webAppUrl: string): TelegramInlineKeyboardMarkup {
  return {
    inline_keyboard: [[{ text: "Hisobotlarni ochish", web_app: { url: miniAppUrl(webAppUrl, "/reports") } }]],
  };
}

export function doctorAlertKeyboard(params: {
  webAppUrl: string;
  eventType: "NEW_AI_BOOKING" | "HANDOFF_REQUESTED" | "EMERGENCY_103";
  conversationId?: string | null;
  appointmentId?: string | null;
}): TelegramInlineKeyboardMarkup {
  const rows: TelegramInlineKeyboardButton[][] = [];
  if (params.eventType === "NEW_AI_BOOKING") {
    const path = params.appointmentId ? `/?id=${encodeURIComponent(params.appointmentId)}` : "/";
    rows.push([{ text: "Bugun", web_app: { url: miniAppUrl(params.webAppUrl, path) } }]);
    if (params.appointmentId) {
      rows.push([
        { text: "Keldi", callback_data: `v1:att:${params.appointmentId}:came` },
        { text: "Kelmadi", callback_data: `v1:att:${params.appointmentId}:noshow` },
      ]);
    }
  } else {
    const path = params.conversationId
      ? `/chats?c=${encodeURIComponent(params.conversationId)}`
      : "/chats";
    rows.push([{ text: "Chatlar", web_app: { url: miniAppUrl(params.webAppUrl, path) } }]);
    if (params.conversationId) {
      rows.push([
        { text: "AI pauza", callback_data: `v1:conv:${params.conversationId}:pause` },
        { text: "AI yoqish", callback_data: `v1:conv:${params.conversationId}:resume` },
      ]);
    }
  }
  return { inline_keyboard: rows };
}
