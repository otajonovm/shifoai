import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { instagramConnectionTestSchema } from "@shifoai/schemas";
import { InstagramChannelService } from "./instagram.service.js";
import { sealInstagramToken } from "./instagram-token.js";

const CLINIC_ID = "clinic01nur";
const TOKEN = "suat-token-secret";
const KEY = Buffer.alloc(32, 7);

interface ConnectionRow {
  clinicId: string;
  igAccountId: string;
  username: string | null;
  displayName: string | null;
  accessTokenEnc: string | null;
  tokenExpiresAt: Date | null;
  status: "connected" | "disconnected" | "error";
  isEnabled: boolean;
  webhookSubscribed: boolean;
  lastWebhookAt: Date | null;
}

function jsonResponse(ok: boolean, payload: unknown, status = ok ? 200 : 400) {
  return {
    ok,
    status,
    json: async () => payload,
  };
}

function createHarness(fetchFn: typeof fetch) {
  const row: ConnectionRow = {
    clinicId: CLINIC_ID,
    igAccountId: "ig-account-1",
    username: "clinic_ig",
    displayName: "Clinic IG",
    accessTokenEnc: sealInstagramToken(TOKEN, KEY),
    tokenExpiresAt: null,
    status: "connected",
    isEnabled: true,
    webhookSubscribed: true,
    lastWebhookAt: null,
  };
  const tx = {
    $executeRaw: async () => 0,
    clinic: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        where.id === CLINIC_ID ? { id: CLINIC_ID } : null,
    },
    instagramConnection: {
      findUnique: async ({ where }: { where: { clinicId: string } }) =>
        where.clinicId === CLINIC_ID ? row : null,
      update: async ({ data }: { data: Partial<ConnectionRow> }) => {
        Object.assign(row, data);
        return row;
      },
    },
  };
  const prisma = {
    $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
  };
  const service = new InstagramChannelService(prisma as never);
  service.useFetch(fetchFn);
  return { service, row };
}

beforeEach(() => {
  vi.stubEnv("META_APP_ID", "app-id-test");
  vi.stubEnv("META_APP_SECRET", "app-secret-test");
  vi.stubEnv("META_LOGIN_CONFIG_ID", "login-config-test");
  vi.stubEnv("DATA_ENCRYPTION_KEY", KEY.toString("base64"));
  vi.stubEnv("INSTAGRAM_GRAPH_VERSION", "v21.0");
  vi.stubEnv("NODE_ENV", "test");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

it("returns Instagram test diagnostics without tokens or conversation PII", async () => {
  const fetchFn = vi.fn(async (input: URL | string) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/ig-account-1") && url.searchParams.get("fields") === "id,username,name") {
      return jsonResponse(true, { id: "ig-account-1", username: "clinic_ig", name: "Clinic IG" });
    }
    if (url.pathname.endsWith("/subscribed_apps")) {
      return jsonResponse(true, {
        data: [{ id: "app-1", name: "ShifoAI", subscribed_fields: ["messages"] }],
      });
    }
    if (url.pathname.endsWith("/debug_token")) {
      return jsonResponse(true, {
        data: {
          is_valid: true,
          type: "USER",
          scopes: ["instagram_manage_messages"],
          granular_scopes: [{ scope: "instagram_manage_messages", target_ids: ["ig-account-1"] }],
        },
      });
    }
    if (url.pathname.endsWith("/conversations")) {
      return jsonResponse(true, {
        data: [{ id: "conv_1", updated_time: "2026-12-22T08:30:00+0000", snippet: "Bemor xabari" }],
      });
    }
    if (url.searchParams.get("fields") === "id,username,name,account_type") {
      return jsonResponse(true, {
        id: "ig-account-1",
        username: "clinic_ig",
        name: "Clinic IG",
        account_type: "BUSINESS",
      });
    }
    return jsonResponse(false, { error: { message: `unexpected ${url.pathname}` } });
  });

  const { service } = createHarness(fetchFn as unknown as typeof fetch);
  const result = instagramConnectionTestSchema.parse(await service.testConnection(CLINIC_ID));
  expect(result.ok).toBe(true);
  expect(result.webhookSubscribed).toBe(true);
  expect(result.tokenDebug).toMatchObject({
    ok: true,
    isValid: true,
    scopes: ["instagram_manage_messages"],
    granularScopes: [{ scope: "instagram_manage_messages", targetIdsCount: 1 }],
  });
  expect(result.conversationsCheck).toMatchObject({ ok: true, count: 1 });
  expect(result.accountCheck).toEqual({ ok: true, accountType: "BUSINESS", error: null });
  const serialized = JSON.stringify(result);
  expect(serialized).not.toContain(TOKEN);
  expect(serialized).not.toContain("app-secret-test");
  expect(serialized).not.toContain("Bemor xabari");
  expect(serialized).not.toContain("target_ids");
});

it("still returns the other diagnostics when conversations Graph API fails", async () => {
  const fetchFn = vi.fn(async (input: URL | string) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/ig-account-1") && url.searchParams.get("fields") === "id,username,name") {
      return jsonResponse(true, { id: "ig-account-1", username: "clinic_ig", name: "Clinic IG" });
    }
    if (url.pathname.endsWith("/subscribed_apps")) {
      return jsonResponse(true, {
        data: [{ id: "app-1", name: "ShifoAI", subscribed_fields: ["messages"] }],
      });
    }
    if (url.pathname.endsWith("/debug_token")) {
      return jsonResponse(true, { data: { is_valid: true, type: "USER", scopes: [] } });
    }
    if (url.pathname.endsWith("/conversations")) {
      return jsonResponse(false, {
        error: { message: "Permissions error", code: 200, error_subcode: 2018218 },
      });
    }
    if (url.searchParams.get("fields") === "id,username,name,account_type") {
      return jsonResponse(true, { id: "ig-account-1", account_type: "BUSINESS" });
    }
    return jsonResponse(false, { error: { message: `unexpected ${url.pathname}` } });
  });

  const { service } = createHarness(fetchFn as unknown as typeof fetch);
  const result = await service.testConnection(CLINIC_ID);
  expect(result.ok).toBe(true);
  expect(result.tokenDebug?.ok).toBe(true);
  expect(result.accountCheck?.accountType).toBe("BUSINESS");
  expect(result.conversationsCheck).toEqual({
    ok: false,
    count: null,
    latestUpdatedTime: null,
    error: { code: 200, error_subcode: 2018218, message: "Permissions error" },
  });
});

it("keeps existing disconnected test fields and leaves diagnostics null", async () => {
  vi.stubEnv("META_APP_ID", "");
  vi.stubEnv("META_APP_SECRET", "");
  const { service } = createHarness(vi.fn() as unknown as typeof fetch);
  const result = instagramConnectionTestSchema.parse(await service.testConnection(CLINIC_ID));
  expect(result).toMatchObject({
    ok: false,
    message: "Meta ilovasi hali sozlanmagan.",
    tokenDebug: null,
    conversationsCheck: null,
    accountCheck: null,
  });
});
