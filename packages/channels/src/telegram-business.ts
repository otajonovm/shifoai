import { readBusinessConnectionFlags } from "./business-connection.js";
import {
  defaultTelegramCapabilities,
  inboundMessageSchema,
  type ChannelAdapter,
  type InboundMessage,
  type OutboundMessage,
  type SendResult,
  type TelegramWebhookEvent,
} from "./types.js";

type TgUser = { id: number; first_name?: string; last_name?: string; username?: string };
type TgChat = { id: number; first_name?: string; last_name?: string; username?: string; title?: string };
type TgMessage = {
  message_id: number;
  date?: number;
  text?: string;
  caption?: string;
  from?: TgUser;
  chat: TgChat;
  business_connection_id?: string;
  sender_business_bot?: TgUser;
};

function displayName(user?: TgUser | TgChat): string | null {
  if (!user) return null;
  const parts = [user.first_name, user.last_name].filter(Boolean);
  if (parts.length) return parts.join(" ");
  if ("title" in user && user.title) return user.title;
  return user.username ?? null;
}

const START_CONNECT = /^\/start(?:@\w+)?\s+connect_([A-Za-z0-9_-]+)/;

function parseStartConnect(message: TgMessage | undefined): TelegramWebhookEvent | null {
  const text = message?.text ?? "";
  const match = START_CONNECT.exec(text);
  const token = match?.[1];
  const userId = message?.from?.id;
  if (!token || userId === undefined) return null;
  return {
    kind: "start_connect",
    token,
    telegramUserId: String(userId),
    userName: displayName(message?.from),
    username: message?.from?.username ?? null,
  };
}

function asInbound(message: TgMessage, accountId: string): InboundMessage {
  return inboundMessageSchema.parse({
    channel: "telegram",
    externalAccountId: accountId,
    externalUserId: String(message.from?.id ?? message.chat.id),
    externalChatId: String(message.chat.id),
    externalMessageId: String(message.message_id),
    text: message.text ?? message.caption ?? null,
    sentAt: new Date((message.date ?? Math.floor(Date.now() / 1000)) * 1000).toISOString(),
    businessConnectionId: message.business_connection_id ?? null,
    externalUserName: displayName(message.from),
    chatDisplayName: displayName(message.chat),
    senderBusinessBotId: message.sender_business_bot?.id
      ? String(message.sender_business_bot.id)
      : null,
  });
}

export class TelegramBusinessAdapter implements ChannelAdapter {
  readonly channel = "telegram" as const;
  readonly capabilities = defaultTelegramCapabilities;

  constructor(
    private readonly botToken: string,
    private readonly webhookSecret: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  verifyWebhookSecret(headerValue: string | undefined): boolean {
    if (!this.webhookSecret) return false;
    return headerValue === this.webhookSecret;
  }

  parseInbound(raw: unknown): InboundMessage {
    const event = this.parseWebhook(raw);
    if (event.kind === "business_message" || event.kind === "edited_business_message") {
      return event.inbound;
    }
    throw new Error("Not an inbound business message");
  }

  parseWebhook(raw: unknown): TelegramWebhookEvent {
    const update = raw as {
      business_connection?: {
        id: string;
        user: TgUser;
        is_enabled?: boolean;
        can_reply?: boolean;
        rights?: { can_reply?: boolean };
      };
      business_message?: TgMessage;
      edited_business_message?: TgMessage;
      message?: TgMessage;
    };

    if (update.business_connection) {
      const bc = update.business_connection;
      const flags = readBusinessConnectionFlags(bc);
      return {
        kind: "business_connection",
        businessConnectionId: bc.id,
        userId: String(bc.user.id),
        userName: displayName(bc.user),
        username: bc.user.username ?? null,
        isEnabled: flags.isEnabled,
        canReply: flags.canReply,
      };
    }

    if (update.business_message) {
      return {
        kind: "business_message",
        inbound: asInbound(update.business_message, "telegram_business"),
      };
    }

    if (update.edited_business_message) {
      return {
        kind: "edited_business_message",
        inbound: asInbound(update.edited_business_message, "telegram_business"),
      };
    }

    const start = parseStartConnect(update.message);
    if (start) return start;

    return { kind: "ignored" };
  }

  async send(message: OutboundMessage): Promise<SendResult> {
    return this.sendText({
      chatId: message.externalUserId,
      text: message.text,
      businessConnectionId: message.businessConnectionId,
    });
  }

  async sendText(params: {
    chatId: string;
    text: string;
    businessConnectionId?: string | null;
  }): Promise<SendResult> {
    if (!this.botToken) {
      throw new Error("Telegram bot token is not configured");
    }
    const url = `https://api.telegram.org/bot${this.botToken}/sendMessage`;
    const body: Record<string, unknown> = {
      chat_id: params.chatId,
      text: params.text,
    };
    if (params.businessConnectionId) {
      body.business_connection_id = params.businessConnectionId;
    }
    const response = await this.fetchFn(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      throw new Error(`Telegram sendMessage failed: ${response.status}`);
    }
    const data = (await response.json()) as { result?: { message_id?: number } };
    return { externalMessageId: String(data.result?.message_id ?? Date.now()) };
  }
}

export function createTelegramBusinessAdapterFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): TelegramBusinessAdapter {
  return new TelegramBusinessAdapter(
    env["TELEGRAM_BOT_TOKEN"]?.trim() ||
      env["TELEGRAM_BUSINESS_BOT_TOKEN"]?.trim() ||
      "",
    env["TELEGRAM_WEBHOOK_SECRET"]?.trim() || "",
  );
}
