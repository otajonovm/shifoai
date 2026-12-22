import { z } from "zod";

export const channelKindSchema = z.enum(["telegram", "instagram", "whatsapp", "voice"]);
export type ChannelKind = z.infer<typeof channelKindSchema>;

export interface ChannelCapabilities {
  canInitiate: boolean;
  windowHours: number | null;
  buttons: boolean;
  voice: boolean;
}

export const inboundMessageSchema = z.strictObject({
  channel: channelKindSchema,
  externalAccountId: z.string().min(1),
  /** Sender Telegram user id (`message.from.id`). */
  externalUserId: z.string().min(1),
  /** Patient chat id (`message.chat.id`). Conversations are keyed by this. */
  externalChatId: z.string().min(1).optional(),
  externalMessageId: z.string().min(1),
  text: z.string().nullable(),
  sentAt: z.string().min(1),
  businessConnectionId: z.string().nullable().optional(),
  externalUserName: z.string().nullable().optional(),
  chatDisplayName: z.string().nullable().optional(),
  senderBusinessBotId: z.string().nullable().optional(),
});
export type InboundMessage = z.infer<typeof inboundMessageSchema>;

export const outboundMessageSchema = z.strictObject({
  channel: channelKindSchema,
  externalAccountId: z.string().min(1),
  externalUserId: z.string().min(1),
  text: z.string().min(1),
  businessConnectionId: z.string().nullable().optional(),
});
export type OutboundMessage = z.infer<typeof outboundMessageSchema>;

export const sendResultSchema = z.strictObject({
  externalMessageId: z.string().min(1),
});
export type SendResult = z.infer<typeof sendResultSchema>;

export type TelegramWebhookEvent =
  | {
      kind: "business_connection";
      businessConnectionId: string;
      userId: string;
      userName: string | null;
      username: string | null;
      isEnabled: boolean;
      canReply: boolean;
    }
  | {
      kind: "start_connect";
      token: string;
      telegramUserId: string;
      userName: string | null;
      username: string | null;
    }
  | {
      kind: "business_message" | "edited_business_message";
      inbound: InboundMessage;
    }
  | { kind: "ignored" };

export interface ChannelAdapter {
  readonly channel: ChannelKind;
  readonly capabilities: ChannelCapabilities;
  /** @deprecated Prefer parseWebhook for Telegram Business. */
  parseInbound(raw: unknown): InboundMessage;
  parseWebhook(raw: unknown): TelegramWebhookEvent;
  send(message: OutboundMessage): Promise<SendResult>;
  sendText(params: {
    chatId: string;
    text: string;
    businessConnectionId?: string | null;
  }): Promise<SendResult>;
  verifyWebhookSecret(headerValue: string | undefined): boolean;
}

export const defaultTelegramCapabilities: ChannelCapabilities = {
  canInitiate: false,
  windowHours: 24,
  buttons: true,
  voice: true,
};
