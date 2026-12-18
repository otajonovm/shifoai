export { readBusinessConnectionFlags } from "./business-connection.js";
export type { BusinessConnectionFlags } from "./business-connection.js";
export {
  createTelegramBusinessAdapterFromEnv,
  TelegramBusinessAdapter,
} from "./telegram-business.js";
export {
  channelKindSchema,
  defaultTelegramCapabilities,
  inboundMessageSchema,
  outboundMessageSchema,
  sendResultSchema,
} from "./types.js";
export type {
  ChannelAdapter,
  ChannelCapabilities,
  ChannelKind,
  InboundMessage,
  OutboundMessage,
  SendResult,
  TelegramWebhookEvent,
} from "./types.js";
