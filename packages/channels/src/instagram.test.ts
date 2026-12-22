import { createHmac } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import {
  buildInstagramAuthorizeUrl,
  buildInstagramUnifiedAuthorizeUrl,
  exchangeInstagramUnifiedAuthCode,
  instagramTokenExpiresAt,
  instagramTokenNeedsRefresh,
  parseInstagramWebhook,
  resolveInstagramUnifiedAccount,
  sendInstagramTextMessage,
  subscribeInstagramUnifiedWebhooks,
  usesInstagramUnifiedLogin,
  verifyInstagramWebhookChallenge,
  verifyInstagramWebhookSignature,
} from "./instagram.js";

afterEach(() => {
  vi.unstubAllEnvs();
});

it("accepts a matching webhook challenge and rejects a bad token", () => {
  expect(
    verifyInstagramWebhookChallenge({
      mode: "subscribe",
      verifyToken: "verify-me",
      challenge: "12345",
      expectedToken: "verify-me",
    }),
  ).toBe("12345");
  expect(
    verifyInstagramWebhookChallenge({
      mode: "subscribe",
      verifyToken: "wrong",
      challenge: "12345",
      expectedToken: "verify-me",
    }),
  ).toBeNull();
});

it("validates X-Hub-Signature-256 against the raw body", () => {
  const body = '{"object":"instagram"}';
  const secret = "app-secret";
  const header = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
  expect(verifyInstagramWebhookSignature(body, header, secret)).toBe(true);
  expect(verifyInstagramWebhookSignature(body, header, "other")).toBe(false);
  expect(verifyInstagramWebhookSignature(body, undefined, secret)).toBe(false);
});

it("parses inbound DMs and doctor echoes, and ignores receipts", () => {
  const events = parseInstagramWebhook({
    object: "instagram",
    entry: [
      {
        id: "178414000",
        messaging: [
          {
            sender: { id: "patient_1" },
            recipient: { id: "178414000" },
            timestamp: 1,
            message: { mid: "mid_in", text: "Salom" },
          },
          {
            sender: { id: "178414000" },
            recipient: { id: "patient_1" },
            timestamp: 2,
            message: { mid: "mid_echo", text: "Javob", is_echo: true },
          },
          {
            sender: { id: "patient_1" },
            recipient: { id: "178414000" },
            read: { mid: "mid_in" },
          },
        ],
      },
    ],
  });
  expect(events.map((event) => event.kind)).toEqual(["inbound", "echo", "ignored"]);
});

it("parses Unified Login messaging payloads, including array-wrapped deliveries", () => {
  const payload = {
    object: "instagram",
    entry: [
      {
        id: "ig-account-1",
        messaging: [
          {
            sender: { id: "patient_1" },
            recipient: { id: "ig-account-1" },
            timestamp: 1,
            message: { mid: "mid_in", text: "Salom" },
          },
          {
            sender: { id: "ig-account-1" },
            recipient: { id: "patient_1" },
            timestamp: 2,
            message: { mid: "mid_echo", text: "Javob", is_echo: true },
          },
        ],
      },
    ],
  };
  expect(parseInstagramWebhook(payload).map((event) => event.kind)).toEqual(["inbound", "echo"]);
  expect(parseInstagramWebhook([payload]).map((event) => event.kind)).toEqual(["inbound", "echo"]);
});

it("builds a legacy Instagram Login URL when META_LOGIN_CONFIG_ID is unset", () => {
  vi.stubEnv("META_LOGIN_CONFIG_ID", "");
  expect(usesInstagramUnifiedLogin()).toBe(false);
  const url = new URL(
    buildInstagramAuthorizeUrl({
      appId: "app-id-test",
      redirectUri: "https://api.example.test/callback",
      state: "state-1",
    }),
  );
  expect(url.origin + url.pathname).toBe("https://www.instagram.com/oauth/authorize");
  expect(url.searchParams.get("client_id")).toBe("app-id-test");
  expect(url.searchParams.get("scope")).toContain("instagram_business_manage_messages");
});

it("builds a Unified Login URL when a config id is provided", () => {
  const url = new URL(
    buildInstagramUnifiedAuthorizeUrl(
      {
        appId: "app-id-test",
        configId: "login-config-test",
        redirectUri: "https://api.example.test/callback",
        state: "state-1",
      },
      { INSTAGRAM_GRAPH_VERSION: "v21.0" },
    ),
  );
  expect(url.origin + url.pathname).toBe("https://www.facebook.com/v21.0/dialog/oauth");
  expect(url.searchParams.get("client_id")).toBe("app-id-test");
  expect(url.searchParams.get("config_id")).toBe("login-config-test");
  expect(url.searchParams.get("redirect_uri")).toBe("https://api.example.test/callback");
  expect(url.searchParams.get("response_type")).toBe("code");
  expect(url.searchParams.get("override_default_response_type")).toBe("true");
  expect(url.searchParams.get("prompt")).toBe("login");
  expect(url.searchParams.get("state")).toBe("state-1");
});

it("exchanges a Unified Login code and accepts a non-expiring SUAT", async () => {
  const fetchFn = vi.fn(async (input: URL | string) => {
    const url = new URL(String(input));
    expect(url.origin + url.pathname).toBe("https://graph.facebook.com/v21.0/oauth/access_token");
    expect(url.searchParams.get("client_id")).toBe("app-id-test");
    expect(url.searchParams.get("redirect_uri")).toBe("https://api.example.test/callback");
    expect(url.searchParams.get("code")).toBe("oauth-code");
    return {
      ok: true,
      json: async () => ({ access_token: "suat-token", token_type: "bearer" }),
    };
  });

  const exchanged = await exchangeInstagramUnifiedAuthCode(
    fetchFn as unknown as typeof fetch,
    {
      appId: "app-id-test",
      appSecret: "app-secret-test",
      redirectUri: "https://api.example.test/callback",
      code: "oauth-code",
    },
    { INSTAGRAM_GRAPH_VERSION: "v21.0" },
  );
  expect(exchanged).toEqual({ accessToken: "suat-token", userId: null, expiresIn: null });
  expect(instagramTokenExpiresAt(exchanged.expiresIn)).toBeNull();
  expect(instagramTokenNeedsRefresh(null)).toBe(false);
});

it("resolves a Unified Login Instagram account from assigned Instagram accounts first", async () => {
  const requested: string[] = [];
  const fetchFn = vi.fn(async (input: URL | string) => {
    const url = new URL(String(input));
    requested.push(url.pathname);
    if (url.pathname.endsWith("/me/assigned_instagram_accounts")) {
      expect(url.searchParams.get("fields")).toBe("id,username,name");
      return {
        ok: true,
        json: async () => ({
          data: [{ id: "ig-account-3", username: "asset_ig", name: "Asset IG" }],
        }),
      };
    }
    if (url.pathname.endsWith("/debug_token")) {
      return {
        ok: true,
        json: async () => ({
          data: {
            granular_scopes: [{ scope: "instagram_basic", target_ids: ["ig-account-debug"] }],
          },
        }),
      };
    }
    return { ok: false, json: async () => ({}) };
  });

  const profile = await resolveInstagramUnifiedAccount(
    fetchFn as unknown as typeof fetch,
    {
      accessToken: "suat-token",
      appId: "app-id-test",
      appSecret: "app-secret-test",
    },
    { INSTAGRAM_GRAPH_VERSION: "v21.0" },
  );
  expect(profile).toEqual({
    igAccountId: "ig-account-3",
    igUserId: "ig-account-3",
    username: "asset_ig",
    displayName: "Asset IG",
  });
  expect(requested[0]).toBe("/v21.0/me/assigned_instagram_accounts");
  expect(requested.some((path) => path.endsWith("/debug_token"))).toBe(false);
  expect(requested.some((path) => path.endsWith("/me/accounts"))).toBe(false);
});

it("fills missing assigned account fields from the Instagram profile", async () => {
  const fetchFn = vi.fn(async (input: URL | string) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/me/assigned_instagram_accounts")) {
      return {
        ok: true,
        json: async () => ({ data: [{ id: "ig-account-3", username: "asset_ig" }] }),
      };
    }
    if (url.pathname.endsWith("/ig-account-3")) {
      return {
        ok: true,
        json: async () => ({ id: "ig-account-3", username: "asset_ig", name: "Asset IG" }),
      };
    }
    return { ok: false, json: async () => ({}) };
  });

  const profile = await resolveInstagramUnifiedAccount(
    fetchFn as unknown as typeof fetch,
    {
      accessToken: "suat-token",
      appId: "app-id-test",
      appSecret: "app-secret-test",
    },
    { INSTAGRAM_GRAPH_VERSION: "v21.0" },
  );
  expect(profile).toEqual({
    igAccountId: "ig-account-3",
    igUserId: "ig-account-3",
    username: "asset_ig",
    displayName: "Asset IG",
  });
});

it("falls back to debug_token target ids when assigned Instagram accounts are empty", async () => {
  const requested: string[] = [];
  const fetchFn = vi.fn(async (input: URL | string) => {
    const url = new URL(String(input));
    requested.push(url.pathname);
    if (url.pathname.endsWith("/me/assigned_instagram_accounts")) {
      return { ok: true, json: async () => ({ data: [] }) };
    }
    if (url.pathname.endsWith("/debug_token")) {
      return {
        ok: true,
        json: async () => ({
          data: {
            granular_scopes: [
              { scope: "instagram_basic", target_ids: ["ig-account-1"] },
              { scope: "instagram_manage_messages", target_ids: ["ig-account-1"] },
            ],
          },
        }),
      };
    }
    if (url.pathname.endsWith("/ig-account-1")) {
      return {
        ok: true,
        json: async () => ({ id: "ig-account-1", username: "clinic_ig", name: "Clinic IG" }),
      };
    }
    return { ok: false, json: async () => ({}) };
  });

  const profile = await resolveInstagramUnifiedAccount(
    fetchFn as unknown as typeof fetch,
    {
      accessToken: "suat-token",
      appId: "app-id-test",
      appSecret: "app-secret-test",
    },
    { INSTAGRAM_GRAPH_VERSION: "v21.0" },
  );
  expect(profile).toEqual({
    igAccountId: "ig-account-1",
    igUserId: "ig-account-1",
    username: "clinic_ig",
    displayName: "Clinic IG",
  });
  expect(requested[0]).toBe("/v21.0/me/assigned_instagram_accounts");
});

it("falls back to debug_token when assigned Instagram accounts fail", async () => {
  const fetchFn = vi.fn(async (input: URL | string) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/me/assigned_instagram_accounts")) {
      throw new Error("assigned lookup failed");
    }
    if (url.pathname.endsWith("/debug_token")) {
      return {
        ok: true,
        json: async () => ({
          data: {
            granular_scopes: [{ scope: "instagram_manage_messages", target_ids: ["ig-account-1"] }],
          },
        }),
      };
    }
    if (url.pathname.endsWith("/ig-account-1")) {
      return {
        ok: true,
        json: async () => ({ id: "ig-account-1", username: "clinic_ig", name: "Clinic IG" }),
      };
    }
    return { ok: false, json: async () => ({}) };
  });

  const profile = await resolveInstagramUnifiedAccount(
    fetchFn as unknown as typeof fetch,
    {
      accessToken: "suat-token",
      appId: "app-id-test",
      appSecret: "app-secret-test",
    },
    { INSTAGRAM_GRAPH_VERSION: "v21.0" },
  );
  expect(profile.igAccountId).toBe("ig-account-1");
  expect(profile.username).toBe("clinic_ig");
});

it("resolves a Page-linked Instagram account from me/accounts", async () => {
  const fetchFn = vi.fn(async (input: URL | string) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/me/assigned_instagram_accounts")) {
      return { ok: false, json: async () => ({ error: { message: "unavailable" } }) };
    }
    if (url.pathname.endsWith("/me/accounts")) {
      return {
        ok: true,
        json: async () => ({
          data: [
            {
              id: "page-1",
              name: "Clinic Page",
              instagram_business_account: {
                id: "ig-account-2",
                username: "page_ig",
                name: "Page IG",
              },
            },
          ],
        }),
      };
    }
    if (url.pathname.endsWith("/ig-account-2")) {
      return {
        ok: true,
        json: async () => ({ id: "ig-account-2", username: "page_ig", name: "Page IG" }),
      };
    }
    return { ok: false, json: async () => ({ data: [] }) };
  });

  const profile = await resolveInstagramUnifiedAccount(
    fetchFn as unknown as typeof fetch,
    {
      accessToken: "suat-token",
      appId: "app-id-test",
      appSecret: "app-secret-test",
    },
    { INSTAGRAM_GRAPH_VERSION: "v21.0" },
  );
  expect(profile.igAccountId).toBe("ig-account-2");
  expect(profile.username).toBe("page_ig");
});

it("treats Unified Login webhook subscribe failures as best-effort", async () => {
  const fetchFn = vi.fn(async () => ({
    ok: false,
    json: async () => ({ error: { message: "subscribe failed" } }),
  }));
  await expect(
    subscribeInstagramUnifiedWebhooks(
      fetchFn as unknown as typeof fetch,
      "suat-token",
      "ig-account-1",
      { INSTAGRAM_GRAPH_VERSION: "v21.0" },
    ),
  ).resolves.toBe(false);
});

it("sends Unified Login DMs through graph.facebook.com", async () => {
  vi.stubEnv("META_LOGIN_CONFIG_ID", "login-config-test");
  vi.stubEnv("INSTAGRAM_GRAPH_VERSION", "v21.0");
  const fetchFn = vi.fn(async (input: URL | string, init?: RequestInit) => {
    expect(String(input)).toBe("https://graph.facebook.com/v21.0/ig-account-1/messages");
    expect(init?.headers).toMatchObject({ authorization: "Bearer suat-token" });
    return { ok: true, json: async () => ({ message_id: "mid_out" }) };
  });
  await expect(
    sendInstagramTextMessage(fetchFn as unknown as typeof fetch, {
      accessToken: "suat-token",
      recipientId: "patient_1",
      text: "Salom",
      igAccountId: "ig-account-1",
    }),
  ).resolves.toEqual({ externalMessageId: "mid_out" });
});

it("keeps Instagram Login DMs on graph.instagram.com when config id is unset", async () => {
  vi.stubEnv("META_LOGIN_CONFIG_ID", "");
  vi.stubEnv("INSTAGRAM_GRAPH_VERSION", "v21.0");
  const fetchFn = vi.fn(async (input: URL | string) => {
    expect(String(input)).toContain("https://graph.instagram.com/v21.0/me/messages");
    return { ok: true, json: async () => ({ message_id: "mid_out" }) };
  });
  await expect(
    sendInstagramTextMessage(fetchFn as unknown as typeof fetch, {
      accessToken: "ig-user-token",
      recipientId: "patient_1",
      text: "Salom",
    }),
  ).resolves.toEqual({ externalMessageId: "mid_out" });
});
