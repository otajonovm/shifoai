import {
  fetchInstagramConversationMessages,
  type InstagramConversationsPollResult,
  type InstagramPolledMessage,
} from "@shifoai/channels";

export const INSTAGRAM_POLL_DEFAULT_INTERVAL_MS = 15_000;
export const INSTAGRAM_POLL_MIN_INTERVAL_MS = 5_000;
export const INSTAGRAM_POLL_WEBHOOK_YIELD_MS = 5 * 60 * 1000;
export const INSTAGRAM_POLL_MAX_MESSAGE_AGE_MS = 10 * 60 * 1000;
export const INSTAGRAM_POLL_LOCK_TTL_MS = 30_000;

export interface InstagramPollTarget {
  clinicId: string;
  igAccountId: string;
  lastWebhookAt: Date | null;
  connectedAt: Date;
  updatedAt: Date;
}

export interface InstagramPollStore {
  getWatermark(clinicId: string): Promise<Date | null>;
  setWatermark(clinicId: string, at: Date): Promise<void>;
  tryLock(): Promise<boolean>;
  unlock(): Promise<void>;
}

export interface InstagramPollLogger {
  log(message: string): void;
  warn(message: string): void;
}

export interface InstagramPollIngestResult {
  accepted: true;
  duplicate?: boolean;
}

export interface InstagramConversationPollerDeps {
  listTargets: () => Promise<InstagramPollTarget[]>;
  readAccessToken: (clinicId: string) => Promise<string | null>;
  ingest: (
    clinicId: string,
    event: {
      senderId: string;
      messageId: string;
      text: string;
      displayName?: string | null;
      messages?: Array<{ messageId: string; text: string }>;
    },
  ) => Promise<InstagramPollIngestResult>;
  fetchConversations?: (input: {
    accessToken: string;
    igAccountId: string;
  }) => Promise<InstagramConversationsPollResult>;
  store: InstagramPollStore;
  now?: () => Date;
  logger?: InstagramPollLogger;
}

export function instagramPollEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env["INSTAGRAM_POLL_ENABLED"]?.trim().toLowerCase() !== "false";
}

export function instagramPollIntervalMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env["INSTAGRAM_POLL_INTERVAL_MS"]?.trim();
  if (!raw) return INSTAGRAM_POLL_DEFAULT_INTERVAL_MS;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return INSTAGRAM_POLL_DEFAULT_INTERVAL_MS;
  return Math.max(INSTAGRAM_POLL_MIN_INTERVAL_MS, Math.floor(parsed));
}

export interface InstagramPollInboundGroup {
  senderId: string;
  displayName: string | null;
  messages: InstagramPolledMessage[];
}

/** Group consecutive unseen messages from the same sender into one AI turn. */
export function coalesceConsecutiveInstagramPollMessages(
  messages: readonly InstagramPolledMessage[],
): InstagramPollInboundGroup[] {
  const groups: InstagramPollInboundGroup[] = [];
  for (const message of messages) {
    const senderId = message.fromId;
    if (!senderId) continue;
    const last = groups.at(-1);
    if (last && last.senderId === senderId) {
      last.messages.push(message);
      if (!last.displayName) last.displayName = instagramPollDisplayName(message);
      continue;
    }
    groups.push({
      senderId,
      displayName: instagramPollDisplayName(message),
      messages: [message],
    });
  }
  return groups;
}

export function combineInstagramPollTexts(
  messages: readonly { text: string }[],
): string {
  return messages
    .map((message) => message.text.trim())
    .filter(Boolean)
    .join("\n");
}

export function instagramPollDisplayName(message: InstagramPolledMessage): string | null {
  const username = message.fromUsername?.trim() ?? "";
  if (username) return username;
  const name = message.fromName?.trim() ?? "";
  return name || null;
}

export function instagramPollFloor(input: {
  watermark: Date;
  connectedAt: Date;
  now: Date;
}): Date {
  return new Date(
    Math.max(
      input.watermark.getTime(),
      input.connectedAt.getTime(),
      input.now.getTime() - INSTAGRAM_POLL_MAX_MESSAGE_AGE_MS,
    ),
  );
}

export class MemoryInstagramPollStore implements InstagramPollStore {
  private readonly watermarks = new Map<string, Date>();
  private locked = false;

  async getWatermark(clinicId: string): Promise<Date | null> {
    return this.watermarks.get(clinicId) ?? null;
  }

  async setWatermark(clinicId: string, at: Date): Promise<void> {
    this.watermarks.set(clinicId, at);
  }

  async tryLock(): Promise<boolean> {
    if (this.locked) return false;
    this.locked = true;
    return true;
  }

  async unlock(): Promise<void> {
    this.locked = false;
  }
}

export class InstagramConversationPoller {
  private readonly fetchConversations: NonNullable<
    InstagramConversationPollerDeps["fetchConversations"]
  >;
  private readonly now: () => Date;
  private readonly logger: InstagramPollLogger;
  private overlap = false;

  constructor(private readonly deps: InstagramConversationPollerDeps) {
    this.fetchConversations =
      deps.fetchConversations ??
      ((input) => fetchInstagramConversationMessages(fetch, input));
    this.now = deps.now ?? (() => new Date());
    this.logger = deps.logger ?? {
      log: () => undefined,
      warn: () => undefined,
    };
  }

  async pollOnce(): Promise<{ skipped: boolean; processedCount: number }> {
    if (this.overlap) return { skipped: true, processedCount: 0 };
    this.overlap = true;
    let locked = false;
    try {
      locked = await this.deps.store.tryLock();
      if (!locked) return { skipped: true, processedCount: 0 };

      const targets = await this.deps.listTargets();
      let processedCount = 0;
      for (const target of targets) {
        processedCount += await this.pollTarget(target);
      }
      return { skipped: false, processedCount };
    } catch (error) {
      this.logger.warn(
        JSON.stringify({
          event: "instagram_poll_tick_failed",
          errorMessage: error instanceof Error ? error.message.slice(0, 120) : "unknown_error",
        }),
      );
      return { skipped: false, processedCount: 0 };
    } finally {
      if (locked) {
        try {
          await this.deps.store.unlock();
        } catch {
          // Next tick can recover after the lock TTL.
        }
      }
      this.overlap = false;
    }
  }

  private async pollTarget(target: InstagramPollTarget): Promise<number> {
    const now = this.now();
    if (
      target.lastWebhookAt &&
      now.getTime() - target.lastWebhookAt.getTime() <= INSTAGRAM_POLL_WEBHOOK_YIELD_MS
    ) {
      return 0;
    }

    try {
      const existingWatermark = await this.deps.store.getWatermark(target.clinicId);
      if (!existingWatermark) {
        await this.deps.store.setWatermark(target.clinicId, now);
        this.logger.log(
          JSON.stringify({
            event: "instagram_poll_watermark_initialized",
            clinicId: target.clinicId,
            igAccountId: target.igAccountId,
            processedCount: 0,
          }),
        );
        return 0;
      }

      const accessToken = await this.deps.readAccessToken(target.clinicId);
      if (!accessToken) {
        this.logger.warn(
          JSON.stringify({
            event: "instagram_poll_token_missing",
            clinicId: target.clinicId,
            igAccountId: target.igAccountId,
          }),
        );
        return 0;
      }

      const fetched = await this.fetchConversations({
        accessToken,
        igAccountId: target.igAccountId,
      });
      if (!fetched.ok) {
        this.logger.warn(
          JSON.stringify({
            event: "instagram_poll_graph_failed",
            clinicId: target.clinicId,
            igAccountId: target.igAccountId,
            errorCode: fetched.error?.code ?? null,
            errorMessage: fetched.error?.message ?? "conversations request failed",
          }),
        );
        return 0;
      }

      const floor = instagramPollFloor({
        watermark: existingWatermark,
        connectedAt: target.connectedAt,
        now,
      });
      const unseen = fetched.messages
        .filter((message) => this.isEligible(message, target.igAccountId, floor))
        .sort((left, right) => {
          const delta = left.createdTime.getTime() - right.createdTime.getTime();
          return delta !== 0 ? delta : left.id.localeCompare(right.id);
        });

      let processedCount = 0;
      let watermark = existingWatermark;
      for (const group of coalesceConsecutiveInstagramPollMessages(unseen)) {
        const last = group.messages[group.messages.length - 1];
        if (!last) continue;
        const parts = group.messages.map((message) => ({
          messageId: message.id,
          text: message.text.trim(),
        }));
        const result = await this.deps.ingest(target.clinicId, {
          senderId: group.senderId,
          messageId: last.id,
          text: combineInstagramPollTexts(group.messages),
          displayName: group.displayName,
          messages: parts,
        });
        if (!result.duplicate) processedCount += group.messages.length;
        for (const message of group.messages) {
          if (message.createdTime.getTime() > watermark.getTime()) {
            watermark = message.createdTime;
          }
        }
      }

      if (watermark.getTime() > existingWatermark.getTime()) {
        await this.deps.store.setWatermark(target.clinicId, watermark);
      }

      if (processedCount > 0) {
        this.logger.log(
          JSON.stringify({
            event: "instagram_poll_processed",
            clinicId: target.clinicId,
            igAccountId: target.igAccountId,
            processedCount,
          }),
        );
      }
      return processedCount;
    } catch (error) {
      this.logger.warn(
        JSON.stringify({
          event: "instagram_poll_connection_failed",
          clinicId: target.clinicId,
          igAccountId: target.igAccountId,
          errorMessage: error instanceof Error ? error.message.slice(0, 120) : "unknown_error",
        }),
      );
      return 0;
    }
  }

  private isEligible(message: InstagramPolledMessage, igAccountId: string, floor: Date): boolean {
    if (!message.id.trim()) return false;
    if (!message.fromId || message.fromId === igAccountId) return false;
    if (!message.text.trim()) return false;
    return message.createdTime.getTime() > floor.getTime();
  }
}
