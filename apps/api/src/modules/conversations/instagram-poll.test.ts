import { expect, it, vi } from "vitest";
import type { InstagramPolledMessage } from "@shifoai/channels";
import {
  InstagramConversationPoller,
  MemoryInstagramPollStore,
  coalesceConsecutiveInstagramPollMessages,
  combineInstagramPollTexts,
  instagramPollEnabled,
  instagramPollIntervalMs,
  type InstagramConversationPollerDeps,
  type InstagramPollTarget,
} from "./instagram-poll.js";

const NOW = new Date("2026-12-23T12:00:00.000Z");
const CLINIC_ID = "clinic01nur";
const IG_ACCOUNT_ID = "178414000";

function target(overrides: Partial<InstagramPollTarget> = {}): InstagramPollTarget {
  return {
    clinicId: CLINIC_ID,
    igAccountId: IG_ACCOUNT_ID,
    lastWebhookAt: null,
    connectedAt: new Date("2026-12-01T00:00:00.000Z"),
    updatedAt: new Date("2026-12-20T00:00:00.000Z"),
    ...overrides,
  };
}

function message(overrides: Partial<InstagramPolledMessage> = {}): InstagramPolledMessage {
  return {
    id: "mid_new",
    createdTime: new Date("2026-12-23T12:00:05.000Z"),
    fromId: "patient_1",
    fromUsername: "bemor_1",
    fromName: "Bemor",
    text: "Ertaga qabul bormi?",
    ...overrides,
  };
}

function createPoller(options: {
  store?: MemoryInstagramPollStore;
  targets?: InstagramPollTarget[];
  messages?: InstagramPolledMessage[];
  fetchOk?: boolean;
  fetchError?: { code: number | null; error_subcode: number | null; message: string };
  ingest?: InstagramConversationPollerDeps["ingest"];
  now?: Date;
  token?: string | null;
}) {
  const store = options.store ?? new MemoryInstagramPollStore();
  const ingest =
    options.ingest ??
    vi.fn<InstagramConversationPollerDeps["ingest"]>(async () => ({ accepted: true as const }));
  const fetchConversations = vi.fn(async () => {
    if (options.fetchOk === false) {
      return {
        ok: false,
        messages: [],
        error: options.fetchError ?? {
          code: 190,
          error_subcode: 463,
          message: "Session has expired",
        },
      };
    }
    return { ok: true, messages: options.messages ?? [], error: null };
  });
  const logs: string[] = [];
  const poller = new InstagramConversationPoller({
    listTargets: async () => options.targets ?? [target()],
    readAccessToken: async () => (options.token === undefined ? "suat-token-secret" : options.token),
    ingest,
    fetchConversations,
    store,
    now: () => options.now ?? NOW,
    logger: {
      log: (line) => logs.push(line),
      warn: (line) => logs.push(line),
    },
  });
  return { poller, store, ingest, fetchConversations, logs };
}

it("reads poll env defaults and clamps the interval", () => {
  expect(instagramPollEnabled({})).toBe(true);
  expect(instagramPollEnabled({ INSTAGRAM_POLL_ENABLED: "false" })).toBe(false);
  expect(instagramPollIntervalMs({})).toBe(15_000);
  expect(instagramPollIntervalMs({ INSTAGRAM_POLL_INTERVAL_MS: "1000" })).toBe(5_000);
  expect(instagramPollIntervalMs({ INSTAGRAM_POLL_INTERVAL_MS: "20000" })).toBe(20_000);
});

it("skips historical messages on the first tick and only stores a watermark", async () => {
  const { poller, store, ingest, fetchConversations } = createPoller({
    messages: [
      message({
        id: "mid_old",
        createdTime: new Date("2026-12-23T11:50:00.000Z"),
        text: "Eski xabar",
      }),
    ],
  });

  await expect(poller.pollOnce()).resolves.toEqual({ skipped: false, processedCount: 0 });
  expect(ingest).not.toHaveBeenCalled();
  expect(fetchConversations).not.toHaveBeenCalled();
  await expect(store.getWatermark(CLINIC_ID)).resolves.toEqual(NOW);
});

it("skips self and echo messages from the connected Instagram account", async () => {
  const store = new MemoryInstagramPollStore();
  await store.setWatermark(CLINIC_ID, new Date("2026-12-23T11:59:00.000Z"));
  const { poller, ingest } = createPoller({
    store,
    now: new Date("2026-12-23T12:00:10.000Z"),
    messages: [
      message({
        id: "mid_echo",
        fromId: IG_ACCOUNT_ID,
        text: "AI javobi",
      }),
      message({
        id: "mid_blank",
        text: "   ",
      }),
      message({
        id: "mid_in",
        text: "Salom",
      }),
    ],
  });

  await expect(poller.pollOnce()).resolves.toEqual({ skipped: false, processedCount: 1 });
  expect(ingest).toHaveBeenCalledTimes(1);
  expect(ingest).toHaveBeenCalledWith(CLINIC_ID, {
    senderId: "patient_1",
    messageId: "mid_in",
    text: "Salom",
    displayName: "bemor_1",
    messages: [{ messageId: "mid_in", text: "Salom" }],
  });
});

it("does not reprocess a Meta mid that was already stored", async () => {
  const store = new MemoryInstagramPollStore();
  await store.setWatermark(CLINIC_ID, new Date("2026-12-23T11:59:00.000Z"));
  const ingest = vi.fn<InstagramConversationPollerDeps["ingest"]>(async () => ({
    accepted: true as const,
    duplicate: true,
  }));
  const { poller } = createPoller({
    store,
    ingest,
    now: new Date("2026-12-23T12:00:10.000Z"),
    messages: [message({ id: "mid_dup", text: "Takror" })],
  });

  await expect(poller.pollOnce()).resolves.toEqual({ skipped: false, processedCount: 0 });
  expect(ingest).toHaveBeenCalledWith(
    CLINIC_ID,
    expect.objectContaining({ messageId: "mid_dup" }),
  );
});

it("yields polling when lastWebhookAt is within the last 5 minutes", async () => {
  const store = new MemoryInstagramPollStore();
  await store.setWatermark(CLINIC_ID, new Date("2026-12-23T11:50:00.000Z"));
  const { poller, ingest, fetchConversations } = createPoller({
    store,
    targets: [
      target({
        lastWebhookAt: new Date("2026-12-23T11:57:00.000Z"),
      }),
    ],
    messages: [message()],
  });

  await expect(poller.pollOnce()).resolves.toEqual({ skipped: false, processedCount: 0 });
  expect(fetchConversations).not.toHaveBeenCalled();
  expect(ingest).not.toHaveBeenCalled();
});

it("processes unseen messages oldest first and coalesces consecutive same-sender texts", async () => {
  const store = new MemoryInstagramPollStore();
  await store.setWatermark(CLINIC_ID, new Date("2026-12-23T11:59:00.000Z"));
  const ingest = vi.fn<InstagramConversationPollerDeps["ingest"]>(async () => ({
    accepted: true as const,
  }));
  const { poller } = createPoller({
    store,
    ingest,
    now: new Date("2026-12-23T12:00:20.000Z"),
    messages: [
      message({
        id: "mid_later",
        createdTime: new Date("2026-12-23T12:00:12.000Z"),
        text: "Ikkinchi",
      }),
      message({
        id: "mid_earlier",
        createdTime: new Date("2026-12-23T12:00:08.000Z"),
        text: "Birinchi",
      }),
    ],
  });

  await expect(poller.pollOnce()).resolves.toEqual({ skipped: false, processedCount: 2 });
  expect(ingest).toHaveBeenCalledTimes(1);
  expect(ingest).toHaveBeenCalledWith(CLINIC_ID, {
    senderId: "patient_1",
    messageId: "mid_later",
    text: "Birinchi\nIkkinchi",
    displayName: "bemor_1",
    messages: [
      { messageId: "mid_earlier", text: "Birinchi" },
      { messageId: "mid_later", text: "Ikkinchi" },
    ],
  });
});

it("coalesces consecutive messages from the same sender into one ingest turn", async () => {
  const store = new MemoryInstagramPollStore();
  await store.setWatermark(CLINIC_ID, new Date("2026-12-23T11:59:00.000Z"));
  const ingest = vi.fn<InstagramConversationPollerDeps["ingest"]>(async () => ({
    accepted: true as const,
  }));
  const { poller } = createPoller({
    store,
    ingest,
    now: new Date("2026-12-23T12:00:20.000Z"),
    messages: [
      message({
        id: "mid_link",
        createdTime: new Date("2026-12-23T12:00:08.000Z"),
        text: "Send me the link",
      }),
      message({
        id: "mid_salom",
        createdTime: new Date("2026-12-23T12:00:10.000Z"),
        text: "salom",
      }),
      message({
        id: "mid_other",
        fromId: "patient_2",
        fromUsername: "bemor_2",
        createdTime: new Date("2026-12-23T12:00:11.000Z"),
        text: "Narxi qancha?",
      }),
    ],
  });

  await expect(poller.pollOnce()).resolves.toEqual({ skipped: false, processedCount: 3 });
  expect(ingest).toHaveBeenCalledTimes(2);
  expect(ingest).toHaveBeenNthCalledWith(1, CLINIC_ID, {
    senderId: "patient_1",
    messageId: "mid_salom",
    text: "Send me the link\nsalom",
    displayName: "bemor_1",
    messages: [
      { messageId: "mid_link", text: "Send me the link" },
      { messageId: "mid_salom", text: "salom" },
    ],
  });
  expect(ingest).toHaveBeenNthCalledWith(
    2,
    CLINIC_ID,
    expect.objectContaining({ senderId: "patient_2", text: "Narxi qancha?" }),
  );
});

it("groups consecutive poll messages by sender without mixing chats", () => {
  const groups = coalesceConsecutiveInstagramPollMessages([
    message({ id: "a", text: "Send me the link" }),
    message({ id: "b", text: "salom" }),
    message({ id: "c", fromId: "patient_2", text: "hello" }),
  ]);
  expect(groups).toHaveLength(2);
  expect(combineInstagramPollTexts(groups[0]?.messages ?? [])).toBe("Send me the link\nsalom");
});

it("skips messages older than the watermark, connection time, or 10-minute floor", async () => {
  const store = new MemoryInstagramPollStore();
  await store.setWatermark(CLINIC_ID, new Date("2026-12-23T11:40:00.000Z"));
  const { poller, ingest } = createPoller({
    store,
    now: NOW,
    targets: [target({ connectedAt: new Date("2026-12-23T11:00:00.000Z") })],
    messages: [
      message({
        id: "mid_stale",
        createdTime: new Date("2026-12-23T11:49:00.000Z"),
        text: "O'n daqiqadan eski",
      }),
      message({
        id: "mid_recent",
        createdTime: new Date("2026-12-23T11:55:00.000Z"),
        text: "Yangi",
      }),
    ],
  });

  await expect(poller.pollOnce()).resolves.toEqual({ skipped: false, processedCount: 1 });
  expect(ingest).toHaveBeenCalledTimes(1);
  expect(ingest).toHaveBeenCalledWith(
    CLINIC_ID,
    expect.objectContaining({ messageId: "mid_recent" }),
  );
});

it("handles Graph errors without throwing or logging tokens or message text", async () => {
  const store = new MemoryInstagramPollStore();
  await store.setWatermark(CLINIC_ID, new Date("2026-12-23T11:59:00.000Z"));
  const { poller, ingest, logs } = createPoller({
    store,
    fetchOk: false,
    messages: [message({ text: "Maxfiy bemor matni" })],
  });

  await expect(poller.pollOnce()).resolves.toEqual({ skipped: false, processedCount: 0 });
  expect(ingest).not.toHaveBeenCalled();
  const serialized = logs.join("\n");
  expect(serialized).toContain("instagram_poll_graph_failed");
  expect(serialized).toContain("Session has expired");
  expect(serialized).toContain(CLINIC_ID);
  expect(serialized).not.toContain("suat-token-secret");
  expect(serialized).not.toContain("Maxfiy bemor matni");
});

it("does not overlap concurrent poll ticks", async () => {
  const store = new MemoryInstagramPollStore();
  await store.setWatermark(CLINIC_ID, new Date("2026-12-23T11:59:00.000Z"));
  let release: (() => void) | undefined;
  const fetchConversations = vi.fn(
    () =>
      new Promise<{ ok: true; messages: InstagramPolledMessage[]; error: null }>((resolve) => {
        release = () => resolve({ ok: true, messages: [], error: null });
      }),
  );
  const poller = new InstagramConversationPoller({
    listTargets: async () => [target()],
    readAccessToken: async () => "token",
    ingest: async () => ({ accepted: true }),
    fetchConversations,
    store,
    now: () => NOW,
  });

  const first = poller.pollOnce();
  await vi.waitFor(() => {
    expect(fetchConversations).toHaveBeenCalledTimes(1);
  });
  await expect(poller.pollOnce()).resolves.toEqual({ skipped: true, processedCount: 0 });
  release?.();
  await expect(first).resolves.toEqual({ skipped: false, processedCount: 0 });
});
