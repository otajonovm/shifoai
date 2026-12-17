export const QUEUE_NAMES = {
  ai: "ai",
  channelOutbound: "channel-outbound",
  reminders: "reminders",
  imports: "imports",
  stt: "stt",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

export const WORKER_QUEUES: readonly QueueName[] = [
  QUEUE_NAMES.ai,
  QUEUE_NAMES.channelOutbound,
  QUEUE_NAMES.reminders,
  QUEUE_NAMES.imports,
  QUEUE_NAMES.stt,
];
