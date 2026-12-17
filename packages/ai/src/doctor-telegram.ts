/** Prefer DOCTOR_BOT_TOKEN; accept TELEGRAM_DOCTOR_BOT_TOKEN as alias. */
export function doctorBotTokenFromEnv(env: NodeJS.ProcessEnv = process.env): string | null {
  const primary = env["DOCTOR_BOT_TOKEN"]?.trim();
  if (primary) return primary;
  const alias = env["TELEGRAM_DOCTOR_BOT_TOKEN"]?.trim();
  return alias && alias.length > 0 ? alias : null;
}

export type DoctorTelegramSendResult =
  | { status: "sent" }
  | { status: "skipped"; reason: string }
  | { status: "failed"; reason: string };

export async function sendDoctorTelegramMessage(params: {
  token: string | null | undefined;
  chatId: string | null | undefined;
  text: string;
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
