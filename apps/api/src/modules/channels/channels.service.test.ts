import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { TelegramWebhookEvent } from "@shifoai/channels";
import { ChannelsService } from "./channels.service.js";
import { TelegramConnectIndex, type TelegramLookupDb } from "./telegram-connect-index.js";
import { DEMO_TELEGRAM_TEST_MESSAGE } from "./telegram-state.js";

interface Row {
  id: string;
  clinicId: string;
  channel: "telegram_business";
  businessConnectionId: string | null;
  botUsername: string | null;
  status: "active" | "disconnected" | "pending";
  metadata: Record<string, string | boolean>;
  updatedAt: Date;
}

function businessEvent(
  patch: Partial<Extract<TelegramWebhookEvent, { kind: "business_connection" }>> = {},
): Extract<TelegramWebhookEvent, { kind: "business_connection" }> {
  return {
    kind: "business_connection",
    businessConnectionId: "BcReal123",
    userId: "77",
    userName: "Madina",
    username: "dr_madina",
    isEnabled: true,
    canReply: true,
    ...patch,
  };
}

function createHarness(lookup?: (sql: string, values: unknown[]) => Array<{ clinic_id: string }>) {
  const rows: Row[] = [];
  const audits: Array<Record<string, unknown>> = [];
  let seq = 0;
  const tx = {
    $executeRaw: async () => 0,
    clinic: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        where.id === "missing" ? null : { id: where.id },
    },
    channelConnection: {
      findMany: async ({ where }: { where: { clinicId: string; channel: string } }) =>
        rows
          .filter((row) => row.clinicId === where.clinicId && row.channel === where.channel)
          .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()),
      create: async ({ data }: { data: Omit<Row, "id" | "updatedAt"> }) => {
        const row: Row = { ...data, id: `cc_${++seq}`, updatedAt: new Date() };
        rows.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => {
        const row = rows.find((item) => item.id === where.id);
        if (!row) throw new Error("missing row");
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const index = rows.findIndex((item) => item.id === where.id);
        if (index >= 0) rows.splice(index, 1);
      },
    },
    auditLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        audits.push(data);
        return data;
      },
    },
  };
  const prisma = {
    $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
    $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) =>
      lookup?.(strings.join(" "), values) ?? [],
  };
  const service = new ChannelsService(prisma as never);
  return { service, rows, audits };
}

beforeEach(() => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
  vi.stubEnv("TELEGRAM_BUSINESS_BOT_TOKEN", "");
  vi.stubEnv("NODE_ENV", "test");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("still exposes channel capabilities", () => {
  expect(createHarness().service.capabilities().buttons).toBe(true);
});

it("links a clinic from a one-time code, then pauses, disconnects, and reconnects", async () => {
  const { service, rows, audits } = createHarness();
  const issued = await service.createConnectToken("clinica01", "user_a");
  expect(issued.code.length).toBeGreaterThan(10);
  expect(issued.deepLink).toBeNull();
  expect(JSON.stringify(audits)).not.toContain(issued.code);

  const pending = await service.getStatus("clinica01");
  expect(pending.status).toBe("disconnected");
  expect(pending.pendingLink?.code).toBe(issued.code);
  expect(pending.botConfigured).toBe(false);

  await service.applyTelegramWebhook({
    kind: "start_connect",
    token: "not-the-code",
    telegramUserId: "1",
    userName: null,
    username: null,
  });
  expect((await service.getStatus("clinica01")).doctorLinked).toBe(false);

  const seenBodies: string[] = [];
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:test");
  vi.stubGlobal("fetch", async (_input: string, init?: RequestInit) => {
    seenBodies.push(String(init?.body ?? ""));
    return { ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }) };
  });
  await service.applyTelegramWebhook({
    kind: "start_connect",
    token: issued.code,
    telegramUserId: "77",
    userName: "Madina",
    username: "dr_madina",
  });
  const linked = await service.getStatus("clinica01");
  expect(linked.doctorLinked).toBe(true);
  expect(linked.account?.telegramUserId).toBe("77");
  expect(linked.pendingLink).toBeNull();
  expect(seenBodies.join("")).toContain("ShifoAI bog'landi");
  expect(seenBodies.join("")).not.toContain(issued.code);

  await service.applyTelegramWebhook(businessEvent());
  expect((await service.getStatus("clinica01")).status).toBe("connected");
  expect((await service.getStatus("clinica01")).businessConnectionSummary).toBe("••••l123");
  await expect(service.allowsAutomation("clinica01", "BcReal123")).resolves.toBe(true);

  await service.applyTelegramWebhook(businessEvent({ isEnabled: false, canReply: false }));
  expect((await service.getStatus("clinica01")).status).toBe("disabled");
  await expect(service.allowsAutomation("clinica01", "BcReal123")).resolves.toBe(false);

  expect((await service.disconnect("clinica01", "user_a")).status).toBe("disconnected");
  await service.applyTelegramWebhook(businessEvent());
  expect((await service.getStatus("clinica01")).status).toBe("disconnected");

  const again = await service.createConnectToken("clinica01", "user_a");
  await service.applyTelegramWebhook({
    kind: "start_connect",
    token: again.code,
    telegramUserId: "77",
    userName: "Madina",
    username: "dr_madina",
  });
  await service.applyTelegramWebhook(businessEvent());
  expect((await service.getStatus("clinica01")).status).toBe("connected");
  expect(rows.filter((row) => row.clinicId === "clinica01")).toHaveLength(1);
});

it("routes a business connection by clinic slug and ignores an unknown slug", async () => {
  const { service, rows } = createHarness((sql, values) => {
    if (sql.includes("telegram_lookup_clinic_slug") && values[0] === "nur") {
      return [{ clinic_id: "clinicnur1" }];
    }
    return [];
  });
  await service.applyTelegramWebhook(businessEvent({ businessConnectionId: "BcSlug1" }), "nur");
  expect(rows.map((row) => row.clinicId)).toEqual(["clinicnur1"]);

  await service.applyTelegramWebhook(
    businessEvent({ businessConnectionId: "BcMissing", userId: "999" }),
    "nope",
  );
  expect(rows).toHaveLength(1);
  expect(rows[0]?.businessConnectionId).toBe("BcSlug1");
});

it("falls back to the demo clinic only when the webhook has no slug", async () => {
  const { service, rows } = createHarness();
  await service.applyTelegramWebhook(businessEvent({ businessConnectionId: "BcDemo1" }));
  expect(rows[0]?.clinicId).toBe("clinic01nur");
  expect(rows[0]?.status).toBe("active");
});

it("stores a manual business connection id", async () => {
  const { service } = createHarness();
  const linked = await service.linkManual("clinica01", "user_a", {
    businessConnectionId: "BcManual99",
  });
  expect(linked.status).toBe("connected");
  expect(linked.businessConnectionId).toBe("BcManual99");
  expect(linked.businessConnectionSummary).toBe("••••al99");
});

it("explains demo mode without calling Telegram when the bot token is missing", async () => {
  const fetchFn = vi.fn();
  vi.stubGlobal("fetch", fetchFn);
  const { service } = createHarness();
  const result = await service.testConnection("clinica01");
  expect(result).toMatchObject({
    ok: false,
    mode: "demo",
    message: DEMO_TELEGRAM_TEST_MESSAGE,
  });
  expect(fetchFn).not.toHaveBeenCalled();
});

function stubTelegram(businessConnection: Record<string, unknown>) {
  const methods: string[] = [];
  vi.stubGlobal("fetch", async (input: string) => {
    const url = String(input);
    expect(url.startsWith("https://api.telegram.org/bot")).toBe(true);
    methods.push(url.endsWith("/getBusinessConnection") ? "getBusinessConnection" : "getMe");
    if (url.endsWith("/getMe")) {
      return { ok: true, json: async () => ({ ok: true, result: { username: "shifo_bot" } }) };
    }
    return { ok: true, json: async () => ({ ok: true, result: businessConnection }) };
  });
  return methods;
}

it("verifies the bot and business connection when a token is configured", async () => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:test");
  const methods = stubTelegram({
    is_enabled: true,
    can_reply: true,
    user: { id: 77, first_name: "Madina", username: "dr_madina" },
  });
  const { service } = createHarness();
  await service.linkManual("clinica01", "user_a", { businessConnectionId: "BcReal123" });
  methods.length = 0;
  const result = await service.testConnection("clinica01");
  expect(result.ok).toBe(true);
  expect(result.mode).toBe("live");
  expect(result.botUsername).toBe("shifo_bot");
  expect(result.businessConnectionOk).toBe(true);
  expect(result.message).toMatch(/tasdiqlandi/);
  expect(methods).toEqual(["getMe", "getBusinessConnection"]);
});

it("persists Bot API 9 rights so a paused connection becomes connected", async () => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:test");
  stubTelegram({
    is_enabled: true,
    rights: { can_reply: true, can_read_messages: true },
    user: { id: 77, first_name: "Madina", username: "dr_madina" },
  });
  const { service, rows } = createHarness();
  await service.linkManual("clinica01", "user_a", { businessConnectionId: "BcReal123" });
  await service.applyTelegramWebhook(businessEvent({ isEnabled: false, canReply: false }));
  expect((await service.getStatus("clinica01")).status).toBe("disabled");
  expect((await service.getStatus("clinica01")).canReply).toBe(false);

  const result = await service.testConnection("clinica01");
  const status = await service.getStatus("clinica01");
  const row = rows.find((item) => item.clinicId === "clinica01");

  expect(result.ok).toBe(true);
  expect(result.businessConnectionOk).toBe(true);
  expect(result.status).toBe("connected");
  expect(result.message).toMatch(/tasdiqlandi/);
  expect(status.status).toBe("connected");
  expect(status.canReply).toBe(true);
  expect(status.isEnabled).toBe(true);
  expect(row?.status).toBe("active");
  expect(row?.metadata["canReply"]).toBe(true);
  expect(row?.metadata["isEnabled"]).toBe(true);
  expect(row?.metadata["paused"]).toBe(false);
  await expect(service.allowsAutomation("clinica01", "BcReal123")).resolves.toBe(true);
});

it("persists rights.can_reply when a legacy can_reply false is also present", async () => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:test");
  stubTelegram({
    is_enabled: true,
    can_reply: false,
    rights: { can_reply: true },
    user: { id: 77, first_name: "Madina", username: "dr_madina" },
  });
  const { service, rows } = createHarness();
  await service.linkManual("clinica01", "user_a", { businessConnectionId: "BcReal123" });
  await service.applyTelegramWebhook(businessEvent({ isEnabled: true, canReply: false }));

  const result = await service.testConnection("clinica01");
  const row = rows.find((item) => item.clinicId === "clinica01");

  expect(result.ok).toBe(true);
  expect(result.status).toBe("connected");
  expect(row?.status).toBe("active");
  expect(row?.metadata["canReply"]).toBe(true);
  expect(row?.metadata["isEnabled"]).toBe(true);
});

it("persists a disabled connection when Telegram reports is_enabled or can_reply false", async () => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:test");
  stubTelegram({
    is_enabled: false,
    can_reply: false,
    user: { id: 77, first_name: "Madina", username: "dr_madina" },
  });
  const { service, rows } = createHarness();
  await service.linkManual("clinica01", "user_a", { businessConnectionId: "BcReal123" });

  const result = await service.testConnection("clinica01");
  const status = await service.getStatus("clinica01");
  const row = rows.find((item) => item.clinicId === "clinica01");

  expect(result.ok).toBe(false);
  expect(result.businessConnectionOk).toBe(false);
  expect(result.message).toMatch(/to'xtatgan/);
  expect(status.status).toBe("disabled");
  expect(status.canReply).toBe(false);
  expect(status.isEnabled).toBe(false);
  expect(row?.status).toBe("disconnected");
  expect(row?.metadata["canReply"]).toBe(false);
  expect(row?.metadata["isEnabled"]).toBe(false);
  expect(row?.metadata["paused"]).toBe(true);
  await expect(service.allowsAutomation("clinica01", "BcReal123")).resolves.toBe(false);
});

it("resolves connect tokens from the database lookup when process memory misses", async () => {
  const calls: string[] = [];
  const index = new TelegramConnectIndex({
    $queryRaw: async (strings: TemplateStringsArray) => {
      calls.push(strings.join(" "));
      return [{ clinic_id: "clinicsql1" }];
    },
  } as unknown as TelegramLookupDb);
  await expect(index.clinicIdForToken("abc")).resolves.toBe("clinicsql1");
  expect(calls[0]).toContain("telegram_lookup_connect_token");

  await index.rememberToken("mem", "clinicmem1", new Date(Date.now() + 60_000));
  calls.length = 0;
  await expect(index.clinicIdForToken("mem")).resolves.toBe("clinicmem1");
  expect(calls).toEqual([]);
});

it("treats a failed clinic lookup as unresolved", async () => {
  const index = new TelegramConnectIndex({
    $queryRaw: async () => {
      throw new Error("function missing");
    },
  } as unknown as TelegramLookupDb);
  await expect(index.clinicIdForUser("77")).resolves.toBeNull();
  await expect(index.clinicIdForSlug("  Nur  ")).resolves.toBeNull();
});
