export const QUEUE_NAMES = {
  ai: "ai",
  channelOutbound: "channel-outbound",
  reminders: "reminders",
  imports: "imports",
  stt: "stt",
  doctorNotifications: "doctor-notifications",
  doctorBotInbound: "doctor-bot-inbound",
  doctorDigests: "doctor-digests",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

export const WORKER_QUEUES: readonly QueueName[] = [
  QUEUE_NAMES.ai,
  QUEUE_NAMES.channelOutbound,
  QUEUE_NAMES.reminders,
  QUEUE_NAMES.imports,
  QUEUE_NAMES.stt,
  QUEUE_NAMES.doctorNotifications,
  QUEUE_NAMES.doctorBotInbound,
  QUEUE_NAMES.doctorDigests,
];
