import { createHmac } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import {
  buildInstagramAuthorizeUrl,
  buildInstagramUnifiedAuthorizeUrl,
  checkInstagramAccount,
  checkInstagramConversations,
  debugInstagramAccessToken,
  diagnoseInstagramConnection,
  exchangeInstagramUnifiedAuthCode,
  instagramTokenExpiresAt,
  instagramTokenNeedsRefresh,
  getInstagramSubscribedApps,
  parseInstagramWebhook,
  resolveInstagramUnifiedAccount,
  fetchInstagramConversationMessages,
  INSTAGRAM_POLL_CONVERSATION_FIELDS,
  INSTAGRAM_POLL_CONVERSATION_FIELDS_FALLBACK,
  sendInstagramTextMessage,
  subscribeInstagramUnifiedWebhooks,
  sanitizeInstagramLogMessage,
  subscribeInstagramWebhooks,
  summarizeInstagramWebhook,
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

it("parses Unified Login entry.changes messages payloads", () => {
  const events = parseInstagramWebhook({
    object: "instagram",
    entry: [
      {
        id: "17841451784287628",
        time: 1527459824,
        changes: [
          {
            field: "messages",
            value: {
              sender: { id: "patient_1" },
              recipient: { id: "17841451784287628" },
              timestamp: 1527459824,
              message: { mid: "mid_in", text: "Salom" },
            },
          },
          {
            field: "messages",
            value: {
              sender: { id: "17841451784287628" },
              recipient: { id: "patient_1" },
              timestamp: 1527459825,
              message: { mid: "mid_echo", text: "Javob", is_echo: true },
            },
          },
        ],
      },
    ],
  });
  expect(events).toEqual([
    {
      kind: "inbound",
      igAccountId: "17841451784287628",
      senderId: "patient_1",
      recipientId: "17841451784287628",
      messageId: "mid_in",
      text: "Salom",
      timestamp: 1527459824,
    },
    {
      kind: "echo",
      igAccountId: "17841451784287628",
      senderId: "17841451784287628",
      recipientId: "patient_1",
      messageId: "mid_echo",
      text: "Javob",
      timestamp: 1527459825,
    },
  ]);
});

it("parses Meta dashboard Unified Login sample payloads with entry.id 0", () => {
  const events = parseInstagramWebhook({
    object: "instagram",
    entry: [
      {
        id: "0",
        time: 1744813777,
        changes: [
          {
            field: "messages",
            value: {
              sender: { id: "12334" },
              recipient: { id: "23245" },
              timestamp: "1527459824",
              message: { mid: "random_mid", text: "random_text" },
            },
          },
        ],
      },
    ],
  });
  expect(events).toEqual([
    {
      kind: "inbound",
      igAccountId: "23245",
      senderId: "12334",
      recipientId: "23245",
      messageId: "random_mid",
      text: "random_text",
      timestamp: 1527459824,
    },
  ]);
});

it("filters Unified Login echoes, self messages, and missing text", () => {
  const events = parseInstagramWebhook({
    object: "instagram",
    entry: [
      {
        id: "ig-account-1",
        changes: [
          {
            field: "messages",
            value: {
              sender: { id: "ig-account-1" },
              recipient: { id: "patient_1" },
              timestamp: 3,
              message: { mid: "mid_self", text: "Test", is_self: true },
            },
          },
          {
            field: "messages",
            value: {
              sender: { id: "patient_1" },
              recipient: { id: "ig-account-1" },
              timestamp: 4,
              message: { mid: "mid_empty" },
            },
          },
          {
            field: "comments",
            value: { text: "not a dm" },
          },
          {
            field: "messages",
            value: {
              sender: { id: "patient_1" },
              recipient: { id: "ig-account-1" },
              timestamp: 5,
              message: {
                mid: "mid_image",
                attachments: [{ type: "image", payload: { url: "https://example.test/x" } }],
              },
            },
          },
        ],
      },
    ],
  });
  expect(events.map((event) => event.kind)).toEqual(["echo", "ignored", "inbound"]);
  expect(events[2]).toMatchObject({ kind: "inbound", text: "[Rasm]", messageId: "mid_image" });
});

it("summarizes webhook shape without message text", () => {
  expect(
    summarizeInstagramWebhook({
      object: "instagram",
      entry: [
        {
          id: "ig-account-1",
          messaging: [{ sender: { id: "patient_1" }, message: { mid: "a", text: "secret" } }],
          changes: [
            {
              field: "messages",
              value: {
                sender: { id: "patient_1" },
                recipient: { id: "ig-account-1" },
                message: { mid: "b", text: "secret" },
              },
            },
          ],
        },
      ],
    }),
  ).toEqual({
    object: "instagram",
    entryCount: 1,
    entryIds: ["ig-account-1"],
    messagingCount: 1,
    changesCount: 1,
    parsedEventCount: 1,
  });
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

it("captures sanitized Unified Login webhook subscribe errors", async () => {
  const fetchFn = vi.fn(async () => ({
    ok: false,
    status: 400,
    json: async () => ({
      error: { message: "subscribe failed", code: 100, error_subcode: 33 },
    }),
  }));
  await expect(
    subscribeInstagramUnifiedWebhooks(
      fetchFn as unknown as typeof fetch,
      "suat-token",
      "ig-account-1",
      { INSTAGRAM_GRAPH_VERSION: "v21.0" },
    ),
  ).resolves.toEqual({
    subscribed: false,
    error: "subscribe failed · code 100 · subcode 33",
    failure: {
      status: 400,
      errorCode: 100,
      errorSubcode: 33,
      errorMessage: "subscribe failed",
    },
  });
});

it("captures sanitized legacy Instagram webhook subscribe errors", async () => {
  const fetchFn = vi.fn(async () => ({
    ok: false,
    status: 403,
    json: async () => ({
      error: { message: "permission denied", code: 10, error_subcode: 2018001 },
    }),
  }));
  await expect(
    subscribeInstagramWebhooks(fetchFn as unknown as typeof fetch, "ig-user-token", {
      INSTAGRAM_GRAPH_VERSION: "v21.0",
    }),
  ).resolves.toMatchObject({
    subscribed: false,
    error: "permission denied · code 10 · subcode 2018001",
  });
});

it("reads Unified Login subscribed_apps and never returns the token", async () => {
  vi.stubEnv("META_LOGIN_CONFIG_ID", "login-config-test");
  const fetchFn = vi.fn(async (input: URL | string, init?: RequestInit) => {
    expect(String(input)).toBe("https://graph.facebook.com/v21.0/ig-account-1/subscribed_apps");
    expect(init?.headers).toMatchObject({ authorization: "Bearer suat-token" });
    return {
      ok: true,
      status: 200,
      json: async () => ({
        data: [{ id: "app-1", name: "ShifoAI", subscribed_fields: ["messages"] }],
      }),
    };
  });
  const result = await getInstagramSubscribedApps(
    fetchFn as unknown as typeof fetch,
    "suat-token",
    "ig-account-1",
    { INSTAGRAM_GRAPH_VERSION: "v21.0", META_LOGIN_CONFIG_ID: "login-config-test" },
  );
  expect(result).toEqual({
    subscribed: true,
    apps: [{ id: "app-1", name: "ShifoAI", subscribed_fields: ["messages"] }],
  });
  expect(JSON.stringify(result)).not.toContain("suat-token");
});

it("reports subscribed_apps Graph errors without leaking tokens", async () => {
  const fetchFn = vi.fn(async () => ({
    ok: false,
    status: 400,
    json: async () => ({
      error: {
        message: "Invalid OAuth access token suat-token",
        code: 190,
        error_subcode: 463,
      },
    }),
  }));
  const result = await getInstagramSubscribedApps(
    fetchFn as unknown as typeof fetch,
    "suat-token",
    "ig-account-1",
    { INSTAGRAM_GRAPH_VERSION: "v21.0", META_LOGIN_CONFIG_ID: "login-config-test" },
  );
  expect(result.subscribed).toBe(false);
  expect(result.error).toContain("Invalid OAuth access token");
  expect(result.error).not.toContain("suat-token");
  expect(result.failure).toMatchObject({ status: 400, errorCode: 190, errorSubcode: 463 });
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

it("throws sanitized Instagram send errors with Meta status and codes", async () => {
  const fetchFn = vi.fn(async () => ({
    ok: false,
    status: 400,
    json: async () => ({
      error: {
        message: "Invalid OAuth access token suat-token",
        code: 190,
        error_subcode: 463,
      },
    }),
  }));
  await expect(
    sendInstagramTextMessage(fetchFn as unknown as typeof fetch, {
      accessToken: "suat-token",
      recipientId: "patient_1",
      text: "Salom maxfiy xabar",
      igAccountId: "ig-account-1",
    }),
  ).rejects.toThrow(/status=400 code=190 subcode=463/);
  await expect(
    sendInstagramTextMessage(fetchFn as unknown as typeof fetch, {
      accessToken: "suat-token",
      recipientId: "patient_1",
      text: "Salom maxfiy xabar",
      igAccountId: "ig-account-1",
    }),
  ).rejects.not.toThrow(/suat-token|Salom maxfiy xabar|patient_1/);
});

it("returns sanitized debug_token diagnostics without secrets or target ids", async () => {
  const fetchFn = vi.fn(async (input: URL | string) => {
    const url = new URL(String(input));
    expect(url.origin + url.pathname).toBe("https://graph.facebook.com/v21.0/debug_token");
    expect(url.searchParams.get("input_token")).toBe("suat-token");
    expect(url.searchParams.get("access_token")).toBe("app-id-test|app-secret-test");
    return {
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          is_valid: true,
          type: "USER",
          scopes: ["instagram_manage_messages"],
          granular_scopes: [
            { scope: "instagram_manage_messages", target_ids: ["ig-account-1", "ig-account-2"] },
          ],
          expires_at: 0,
          data_access_expires_at: 1_800_000_000,
          user_id: "should-not-leak",
        },
      }),
    };
  });
  const result = await debugInstagramAccessToken(
    fetchFn as unknown as typeof fetch,
    { accessToken: "suat-token", appId: "app-id-test", appSecret: "app-secret-test" },
    { INSTAGRAM_GRAPH_VERSION: "v21.0" },
  );
  expect(result).toEqual({
    ok: true,
    isValid: true,
    type: "USER",
    scopes: ["instagram_manage_messages"],
    granularScopes: [{ scope: "instagram_manage_messages", targetIdsCount: 2 }],
    expiresAt: null,
    dataAccessExpiresAt: "2027-01-15T08:00:00.000Z",
    error: null,
  });
  expect(JSON.stringify(result)).not.toContain("suat-token");
  expect(JSON.stringify(result)).not.toContain("app-secret-test");
  expect(JSON.stringify(result)).not.toContain("ig-account-1");
  expect(JSON.stringify(result)).not.toContain("should-not-leak");
});

it("returns exact Meta conversations errors without message text or participants", async () => {
  const fetchFn = vi.fn(async (input: URL | string, init?: RequestInit) => {
    expect(String(input)).toBe(
      "https://graph.facebook.com/v21.0/ig-account-1/conversations?platform=instagram&fields=id%2Cupdated_time&limit=5",
    );
    expect(init?.headers).toMatchObject({ authorization: "Bearer suat-token" });
    return {
      ok: false,
      status: 400,
      json: async () => ({
        error: {
          message: "Unsupported get request for suat-token",
          code: 100,
          error_subcode: 33,
        },
        data: [{ id: "conv_1", snippet: "Bemor xabari", participants: { data: [{ username: "bemor" }] } }],
      }),
    };
  });
  const result = await checkInstagramConversations(
    fetchFn as unknown as typeof fetch,
    { accessToken: "suat-token", igAccountId: "ig-account-1" },
    { INSTAGRAM_GRAPH_VERSION: "v21.0" },
  );
  expect(result).toEqual({
    ok: false,
    count: null,
    latestUpdatedTime: null,
    error: {
      code: 100,
      error_subcode: 33,
      message: "Unsupported get request for [redacted]",
    },
  });
  expect(JSON.stringify(result)).not.toContain("Bemor xabari");
  expect(JSON.stringify(result)).not.toContain("bemor");
  expect(JSON.stringify(result)).not.toContain("suat-token");
});

it("counts Instagram conversations and keeps only the latest updated_time", async () => {
  const fetchFn = vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      data: [
        { id: "conv_1", updated_time: "2026-12-20T10:00:00+0000" },
        { id: "conv_2", updated_time: "2026-12-22T08:30:00+0000" },
      ],
    }),
  }));
  await expect(
    checkInstagramConversations(
      fetchFn as unknown as typeof fetch,
      { accessToken: "suat-token", igAccountId: "ig-account-1" },
      { INSTAGRAM_GRAPH_VERSION: "v21.0" },
    ),
  ).resolves.toEqual({
    ok: true,
    count: 2,
    latestUpdatedTime: "2026-12-22T08:30:00.000Z",
    error: null,
  });
});

it("confirms an Instagram account without requesting account_type", async () => {
  const fetchFn = vi.fn(async (input: URL | string, init?: RequestInit) => {
    expect(String(input)).toBe(
      "https://graph.facebook.com/v21.0/ig-account-1?fields=id%2Cusername%2Cname",
    );
    expect(init?.headers).toMatchObject({ authorization: "Bearer suat-token" });
    return {
      ok: true,
      status: 200,
      json: async () => ({
        id: "ig-account-1",
        username: "clinic_ig",
        name: "Clinic IG",
      }),
    };
  });
  const result = await checkInstagramAccount(
    fetchFn as unknown as typeof fetch,
    { accessToken: "suat-token", igAccountId: "ig-account-1" },
    { INSTAGRAM_GRAPH_VERSION: "v21.0" },
  );
  expect(result).toEqual({ ok: true, accountType: null, error: null });
  expect(JSON.stringify(result)).not.toContain("clinic_ig");
  expect(JSON.stringify(result)).not.toContain("Clinic IG");
});

it("keeps remaining Instagram diagnostics when one Graph check throws", async () => {
  const fetchFn = vi.fn(async (input: URL | string) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/debug_token")) {
      throw new Error("debug_token boom");
    }
    if (url.pathname.endsWith("/conversations")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: [{ id: "conv_1", updated_time: "2026-12-22T08:30:00+0000" }] }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ id: "ig-account-1", username: "clinic_ig", name: "Clinic IG" }),
    };
  });
  const result = await diagnoseInstagramConnection(
    fetchFn as unknown as typeof fetch,
    {
      accessToken: "suat-token",
      igAccountId: "ig-account-1",
      appId: "app-id-test",
      appSecret: "app-secret-test",
    },
    { INSTAGRAM_GRAPH_VERSION: "v21.0" },
  );
  expect(result.tokenDebug.ok).toBe(false);
  expect(result.conversationsCheck).toMatchObject({ ok: true, count: 1 });
  expect(result.accountCheck).toEqual({ ok: true, accountType: null, error: null });
});

it("polls Instagram conversations and falls back when participants fields are rejected", async () => {
  const fetchFn = vi.fn(async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input));
    expect(url.origin + url.pathname).toBe(
      "https://graph.facebook.com/v21.0/ig-account-1/conversations",
    );
    expect(url.searchParams.get("platform")).toBe("instagram");
    expect(url.searchParams.get("limit")).toBe("10");
    expect(init?.headers).toMatchObject({ authorization: "Bearer suat-token" });
    if (url.searchParams.get("fields") === INSTAGRAM_POLL_CONVERSATION_FIELDS) {
      return {
        ok: false,
        status: 400,
        json: async () => ({
          error: { message: "Tried accessing nonexisting field (participants)", code: 100 },
        }),
      };
    }
    expect(url.searchParams.get("fields")).toBe(INSTAGRAM_POLL_CONVERSATION_FIELDS_FALLBACK);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        data: [
          {
            id: "conv_1",
            updated_time: "2026-12-23T12:00:00+0000",
            messages: {
              data: [
                {
                  id: "mid_1",
                  created_time: "2026-12-23T12:00:05+0000",
                  from: { id: "patient_1", username: "bemor_1" },
                  message: "Salom",
                },
              ],
            },
          },
        ],
      }),
    };
  });

  const result = await fetchInstagramConversationMessages(
    fetchFn as unknown as typeof fetch,
    { accessToken: "suat-token", igAccountId: "ig-account-1" },
    { INSTAGRAM_GRAPH_VERSION: "v21.0" },
  );
  expect(result.ok).toBe(true);
  expect(result.messages).toEqual([
    {
      id: "mid_1",
      createdTime: new Date("2026-12-23T12:00:05.000Z"),
      fromId: "patient_1",
      fromUsername: "bemor_1",
      fromName: null,
      text: "Salom",
    },
  ]);
  expect(fetchFn).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(result.error)).not.toContain("suat-token");
});

it("redacts tokens from Instagram log messages", () => {
  expect(sanitizeInstagramLogMessage(new Error("send failed token=SECRETTOKENVALUE"))).toBe(
    "send failed token=[redacted]",
  );
  expect(sanitizeInstagramLogMessage(new Error("access_token=abc123xyz"))).toContain(
    "access_token=[redacted]",
  );
});
