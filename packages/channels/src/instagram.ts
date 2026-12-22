import { createHmac, timingSafeEqual } from "node:crypto";

export const INSTAGRAM_WEBHOOK_PATH = "/webhooks/instagram";
export const INSTAGRAM_OAUTH_SCOPES = [
  "instagram_business_basic",
  "instagram_business_manage_messages",
] as const;
export const DEFAULT_INSTAGRAM_GRAPH_VERSION = "v21.0";

export type InstagramMessagingEvent =
  | {
      kind: "inbound";
      igAccountId: string;
      senderId: string;
      recipientId: string;
      messageId: string;
      text: string;
      timestamp: number | null;
    }
  | {
      kind: "echo";
      igAccountId: string;
      senderId: string;
      recipientId: string;
      messageId: string;
      text: string;
      timestamp: number | null;
    }
  | { kind: "ignored"; igAccountId: string | null };

export interface InstagramProfile {
  igAccountId: string;
  igUserId: string | null;
  username: string | null;
  displayName: string | null;
}

export interface InstagramTokenExchange {
  accessToken: string;
  userId: string | null;
  expiresIn: number | null;
}

type FetchLike = typeof fetch;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids: string[] = [];
  for (const item of value) {
    const id = asString(item);
    if (id) ids.push(id);
  }
  return ids;
}

export function instagramGraphVersion(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env["INSTAGRAM_GRAPH_VERSION"]?.trim() || DEFAULT_INSTAGRAM_GRAPH_VERSION;
  return raw.startsWith("v") ? raw : `v${raw}`;
}

export function instagramGraphBase(env: NodeJS.ProcessEnv = process.env): string {
  return `https://graph.instagram.com/${instagramGraphVersion(env)}`;
}

export function facebookGraphBase(env: NodeJS.ProcessEnv = process.env): string {
  return `https://graph.facebook.com/${instagramGraphVersion(env)}`;
}

export function instagramLoginConfigId(env: NodeJS.ProcessEnv = process.env): string {
  return env["META_LOGIN_CONFIG_ID"]?.trim() || "";
}

export function usesInstagramUnifiedLogin(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(instagramLoginConfigId(env));
}

/** Non-expiring tokens (SUAT) store a null expiry and must not be refreshed. */
export function instagramTokenNeedsRefresh(
  tokenExpiresAt: Date | string | null | undefined,
  now = Date.now(),
): boolean {
  if (tokenExpiresAt == null || tokenExpiresAt === "") return false;
  const expiresAt = tokenExpiresAt instanceof Date ? tokenExpiresAt : new Date(tokenExpiresAt);
  if (Number.isNaN(expiresAt.getTime())) return false;
  return expiresAt.getTime() <= now;
}

export function instagramTokenExpiresAt(
  expiresIn: number | null,
  fallbackDays: number | null = null,
  now = Date.now(),
): Date | null {
  if (expiresIn && expiresIn > 0) return new Date(now + expiresIn * 1000);
  if (fallbackDays && fallbackDays > 0) return new Date(now + fallbackDays * 24 * 60 * 60 * 1000);
  return null;
}

export function timingSafeEqualString(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) {
    timingSafeEqual(a, a);
    return false;
  }
  return timingSafeEqual(a, b);
}

export function verifyInstagramWebhookSignature(
  rawBody: Buffer | string,
  header: string | undefined,
  appSecret: string,
): boolean {
  if (!appSecret || !header) return false;
  const prefix = "sha256=";
  if (!header.startsWith(prefix)) return false;
  const provided = header.slice(prefix.length).trim();
  if (!/^[0-9a-fA-F]+$/.test(provided)) return false;
  const digest = createHmac("sha256", appSecret)
    .update(typeof rawBody === "string" ? rawBody : rawBody)
    .digest("hex");
  return timingSafeEqualString(digest.toLowerCase(), provided.toLowerCase());
}

export function verifyInstagramWebhookChallenge(input: {
  mode: string | undefined;
  verifyToken: string | undefined;
  challenge: string | undefined;
  expectedToken: string;
}): string | null {
  if (!input.expectedToken) return null;
  if (input.mode !== "subscribe") return null;
  if (!input.verifyToken || !input.challenge) return null;
  if (!timingSafeEqualString(input.verifyToken, input.expectedToken)) return null;
  return input.challenge;
}

function attachmentPlaceholder(message: Record<string, unknown>): string {
  const attachments = message["attachments"];
  if (!Array.isArray(attachments) || attachments.length === 0) return "";
  const first = asRecord(attachments[0]);
  const type = asString(first?.["type"]) ?? "fayl";
  if (type === "image") return "[Rasm]";
  if (type === "video") return "[Video]";
  if (type === "audio") return "[Audio]";
  return "[Fayl]";
}

function messageText(message: Record<string, unknown>): string {
  const text = asString(message["text"]);
  if (text) return text;
  return attachmentPlaceholder(message);
}

export function parseInstagramWebhook(raw: unknown): InstagramMessagingEvent[] {
  if (Array.isArray(raw)) {
    const events = raw.flatMap((item) => parseInstagramWebhook(item));
    return events.length > 0 ? events : [{ kind: "ignored", igAccountId: null }];
  }
  const root = asRecord(raw);
  if (!root || root["object"] !== "instagram") return [{ kind: "ignored", igAccountId: null }];
  const entries = Array.isArray(root["entry"]) ? root["entry"] : [];
  const events: InstagramMessagingEvent[] = [];

  for (const entryValue of entries) {
    const entry = asRecord(entryValue);
    if (!entry) continue;
    const igAccountId = asString(entry["id"]);
    const messaging = Array.isArray(entry["messaging"]) ? entry["messaging"] : [];
    if (!igAccountId) {
      events.push({ kind: "ignored", igAccountId: null });
      continue;
    }
    if (messaging.length === 0) {
      events.push({ kind: "ignored", igAccountId });
      continue;
    }
    for (const itemValue of messaging) {
      const item = asRecord(itemValue);
      if (!item) {
        events.push({ kind: "ignored", igAccountId });
        continue;
      }
      const message = asRecord(item["message"]);
      if (!message) {
        events.push({ kind: "ignored", igAccountId });
        continue;
      }
      if (message["is_deleted"] === true) {
        events.push({ kind: "ignored", igAccountId });
        continue;
      }
      const senderId = asString(asRecord(item["sender"])?.["id"]);
      const recipientId = asString(asRecord(item["recipient"])?.["id"]);
      const messageId = asString(message["mid"]);
      const text = messageText(message);
      if (!senderId || !recipientId || !messageId || !text) {
        events.push({ kind: "ignored", igAccountId });
        continue;
      }
      const timestamp = asNumber(item["timestamp"]);
      if (message["is_echo"] === true) {
        events.push({
          kind: "echo",
          igAccountId,
          senderId,
          recipientId,
          messageId,
          text,
          timestamp,
        });
        continue;
      }
      events.push({
        kind: "inbound",
        igAccountId,
        senderId,
        recipientId,
        messageId,
        text,
        timestamp,
      });
    }
  }

  return events.length > 0 ? events : [{ kind: "ignored", igAccountId: null }];
}

export function buildInstagramAuthorizeUrl(input: {
  appId: string;
  redirectUri: string;
  state: string;
}): string {
  const url = new URL("https://www.instagram.com/oauth/authorize");
  url.searchParams.set("client_id", input.appId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", INSTAGRAM_OAUTH_SCOPES.join(","));
  url.searchParams.set("state", input.state);
  return url.toString();
}

export function buildInstagramUnifiedAuthorizeUrl(
  input: {
    appId: string;
    configId: string;
    redirectUri: string;
    state: string;
  },
  env: NodeJS.ProcessEnv = process.env,
): string {
  const url = new URL(`https://www.facebook.com/${instagramGraphVersion(env)}/dialog/oauth`);
  url.searchParams.set("client_id", input.appId);
  url.searchParams.set("config_id", input.configId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("override_default_response_type", "true");
  url.searchParams.set("prompt", "login");
  url.searchParams.set("state", input.state);
  return url.toString();
}

function readAccessTokenPayload(payload: unknown): InstagramTokenExchange | null {
  const root = asRecord(payload);
  if (!root) return null;
  const nested = Array.isArray(root["data"]) ? asRecord(root["data"][0]) : null;
  const source = nested ?? root;
  const accessToken = asString(source["access_token"]);
  if (!accessToken) return null;
  return {
    accessToken,
    userId: asString(source["user_id"]),
    expiresIn: asNumber(source["expires_in"]),
  };
}

export async function exchangeInstagramAuthCode(
  fetchFn: FetchLike,
  input: {
    appId: string;
    appSecret: string;
    redirectUri: string;
    code: string;
  },
): Promise<InstagramTokenExchange> {
  const body = new URLSearchParams({
    client_id: input.appId,
    client_secret: input.appSecret,
    grant_type: "authorization_code",
    redirect_uri: input.redirectUri,
    code: input.code.replace(/#_$/, ""),
  });
  const response = await fetchFn("https://api.instagram.com/oauth/access_token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) {
    throw new Error("instagram_code_exchange_failed");
  }
  const parsed = readAccessTokenPayload(await response.json());
  if (!parsed) throw new Error("instagram_code_exchange_failed");
  return parsed;
}

export async function exchangeInstagramLongLivedToken(
  fetchFn: FetchLike,
  input: { appSecret: string; shortLivedToken: string },
): Promise<InstagramTokenExchange> {
  const url = new URL("https://graph.instagram.com/access_token");
  url.searchParams.set("grant_type", "ig_exchange_token");
  url.searchParams.set("client_secret", input.appSecret);
  url.searchParams.set("access_token", input.shortLivedToken);
  const response = await fetchFn(url);
  if (!response.ok) {
    throw new Error("instagram_long_lived_exchange_failed");
  }
  const parsed = readAccessTokenPayload(await response.json());
  if (!parsed) throw new Error("instagram_long_lived_exchange_failed");
  return parsed;
}

export async function fetchInstagramProfile(
  fetchFn: FetchLike,
  accessToken: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<InstagramProfile> {
  const url = new URL(`${instagramGraphBase(env)}/me`);
  url.searchParams.set("fields", "id,user_id,username,name");
  url.searchParams.set("access_token", accessToken);
  const response = await fetchFn(url);
  if (!response.ok) {
    throw new Error("instagram_profile_failed");
  }
  const payload = asRecord(await response.json());
  const id = asString(payload?.["id"]);
  const userId = asString(payload?.["user_id"]);
  const igAccountId = userId ?? id;
  if (!igAccountId) throw new Error("instagram_profile_failed");
  return {
    igAccountId,
    igUserId: id && id !== igAccountId ? id : (userId ?? id),
    username: asString(payload?.["username"]),
    displayName: asString(payload?.["name"]),
  };
}

export async function subscribeInstagramWebhooks(
  fetchFn: FetchLike,
  accessToken: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<boolean> {
  const url = new URL(`${instagramGraphBase(env)}/me/subscribed_apps`);
  url.searchParams.set("subscribed_fields", "messages");
  url.searchParams.set("access_token", accessToken);
  const response = await fetchFn(url, { method: "POST" });
  if (!response.ok) return false;
  const payload = asRecord(await response.json());
  return payload?.["success"] === true;
}

export async function sendInstagramTextMessage(
  fetchFn: FetchLike,
  input: { accessToken: string; recipientId: string; text: string; igAccountId?: string | null },
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ externalMessageId: string }> {
  const unified = usesInstagramUnifiedLogin(env);
  const igAccountId = input.igAccountId?.trim() || "";
  if (unified && !igAccountId) {
    throw new Error("instagram_send_failed");
  }
  const url = unified
    ? new URL(`${facebookGraphBase(env)}/${igAccountId}/messages`)
    : new URL(`${instagramGraphBase(env)}/me/messages`);
  const response = await fetchFn(url, {
    method: "POST",
    headers: {
      authorization: `Bearer ${input.accessToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      recipient: { id: input.recipientId },
      message: { text: input.text },
    }),
  });
  if (!response.ok) {
    throw new Error(`instagram_send_failed_${response.status}`);
  }
  const payload = asRecord(await response.json());
  const messageId = asString(payload?.["message_id"]);
  if (!messageId) throw new Error("instagram_send_failed");
  return { externalMessageId: messageId };
}

const UNIFIED_IG_SCOPES = new Set([
  "instagram_basic",
  "instagram_manage_messages",
  "instagram_business_basic",
  "instagram_business_manage_messages",
]);

function graphAuthHeaders(accessToken: string): { authorization: string } {
  return { authorization: `Bearer ${accessToken}` };
}

async function readGraphJson(response: Response): Promise<Record<string, unknown> | null> {
  try {
    return asRecord(await response.json());
  } catch {
    return null;
  }
}

export async function exchangeInstagramUnifiedAuthCode(
  fetchFn: FetchLike,
  input: {
    appId: string;
    appSecret: string;
    redirectUri: string;
    code: string;
  },
  env: NodeJS.ProcessEnv = process.env,
): Promise<InstagramTokenExchange> {
  const url = new URL(`${facebookGraphBase(env)}/oauth/access_token`);
  url.searchParams.set("client_id", input.appId);
  url.searchParams.set("client_secret", input.appSecret);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("code", input.code.replace(/#_$/, ""));
  const response = await fetchFn(url);
  if (!response.ok) {
    throw new Error("instagram_code_exchange_failed");
  }
  const parsed = readAccessTokenPayload(await response.json());
  if (!parsed) throw new Error("instagram_code_exchange_failed");
  return parsed;
}

async function fetchInstagramUnifiedProfile(
  fetchFn: FetchLike,
  accessToken: string,
  igAccountId: string,
  env: NodeJS.ProcessEnv,
): Promise<InstagramProfile | null> {
  const url = new URL(`${facebookGraphBase(env)}/${igAccountId}`);
  url.searchParams.set("fields", "id,username,name");
  const response = await fetchFn(url, { headers: graphAuthHeaders(accessToken) });
  if (!response.ok) return null;
  const payload = await readGraphJson(response);
  const id = asString(payload?.["id"]);
  if (!id) return null;
  return {
    igAccountId: id,
    igUserId: id,
    username: asString(payload?.["username"]),
    displayName: asString(payload?.["name"]),
  };
}

function profileFromAssignedAccount(rowValue: unknown): InstagramProfile | null {
  const row = asRecord(rowValue);
  const id = asString(row?.["id"]);
  if (!id) return null;
  return {
    igAccountId: id,
    igUserId: id,
    username: asString(row?.["username"]),
    displayName: asString(row?.["name"]),
  };
}

async function fetchAssignedInstagramAccounts(
  fetchFn: FetchLike,
  accessToken: string,
  env: NodeJS.ProcessEnv,
): Promise<InstagramProfile[]> {
  try {
    const assignedUrl = new URL(`${facebookGraphBase(env)}/me/assigned_instagram_accounts`);
    assignedUrl.searchParams.set("fields", "id,username,name");
    const assignedResponse = await fetchFn(assignedUrl, {
      headers: graphAuthHeaders(accessToken),
    });
    if (!assignedResponse.ok) return [];
    const payload = await readGraphJson(assignedResponse);
    const rows = Array.isArray(payload?.["data"]) ? payload["data"] : [];
    const profiles: InstagramProfile[] = [];
    for (const rowValue of rows) {
      const profile = profileFromAssignedAccount(rowValue);
      if (profile) profiles.push(profile);
    }
    return profiles;
  } catch {
    return [];
  }
}

async function collectUnifiedFallbackCandidateIds(
  fetchFn: FetchLike,
  input: { accessToken: string; appId: string; appSecret: string },
  env: NodeJS.ProcessEnv,
): Promise<string[]> {
  const candidates: string[] = [];
  const seen = new Set<string>();
  const push = (id: string | null) => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    candidates.push(id);
  };

  try {
    const debugUrl = new URL(`${facebookGraphBase(env)}/debug_token`);
    debugUrl.searchParams.set("input_token", input.accessToken);
    const debugResponse = await fetchFn(debugUrl, {
      headers: graphAuthHeaders(`${input.appId}|${input.appSecret}`),
    });
    if (debugResponse.ok) {
      const payload = await readGraphJson(debugResponse);
      const data = asRecord(payload?.["data"]);
      const scopes = Array.isArray(data?.["granular_scopes"]) ? data["granular_scopes"] : [];
      for (const scopeValue of scopes) {
        const scope = asRecord(scopeValue);
        const name = asString(scope?.["scope"]);
        if (!name || !UNIFIED_IG_SCOPES.has(name)) continue;
        for (const targetId of asStringArray(scope?.["target_ids"])) {
          push(targetId);
        }
      }
    }
  } catch {
    // Page-linked discovery still runs.
  }

  try {
    const accountsUrl = new URL(`${facebookGraphBase(env)}/me/accounts`);
    accountsUrl.searchParams.set("fields", "id,name,instagram_business_account{id,username,name}");
    const accountsResponse = await fetchFn(accountsUrl, {
      headers: graphAuthHeaders(input.accessToken),
    });
    if (accountsResponse.ok) {
      const payload = await readGraphJson(accountsResponse);
      const rows = Array.isArray(payload?.["data"]) ? payload["data"] : [];
      for (const rowValue of rows) {
        const page = asRecord(rowValue);
        const ig = asRecord(page?.["instagram_business_account"]);
        push(asString(ig?.["id"]));
      }
    }
  } catch {
    // Candidate list may still contain ids from debug_token.
  }

  return candidates;
}

async function resolveAssignedInstagramAccount(
  fetchFn: FetchLike,
  accessToken: string,
  env: NodeJS.ProcessEnv,
): Promise<InstagramProfile | null> {
  const assigned = await fetchAssignedInstagramAccounts(fetchFn, accessToken, env);
  const primary = assigned[0];
  if (!primary) return null;
  if (primary.username && primary.displayName) return primary;
  const enriched = await fetchInstagramUnifiedProfile(
    fetchFn,
    accessToken,
    primary.igAccountId,
    env,
  );
  if (!enriched) return primary;
  return {
    igAccountId: primary.igAccountId,
    igUserId: primary.igUserId,
    username: primary.username ?? enriched.username,
    displayName: primary.displayName ?? enriched.displayName,
  };
}

export async function resolveInstagramUnifiedAccount(
  fetchFn: FetchLike,
  input: {
    accessToken: string;
    appId: string;
    appSecret: string;
    preferredIgAccountId?: string | null;
  },
  env: NodeJS.ProcessEnv = process.env,
): Promise<InstagramProfile> {
  const preferred = input.preferredIgAccountId?.trim() || "";
  if (preferred) {
    const existing = await fetchInstagramUnifiedProfile(fetchFn, input.accessToken, preferred, env);
    if (existing) return existing;
  }

  const assigned = await resolveAssignedInstagramAccount(fetchFn, input.accessToken, env);
  if (assigned) return assigned;

  const candidates = await collectUnifiedFallbackCandidateIds(fetchFn, input, env);
  for (const candidateId of candidates) {
    const profile = await fetchInstagramUnifiedProfile(fetchFn, input.accessToken, candidateId, env);
    if (profile) return profile;
  }
  throw new Error("instagram_profile_failed");
}

export async function subscribeInstagramUnifiedWebhooks(
  fetchFn: FetchLike,
  accessToken: string,
  igAccountId: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<boolean> {
  const url = new URL(`${facebookGraphBase(env)}/${igAccountId}/subscribed_apps`);
  url.searchParams.set("subscribed_fields", "messages");
  try {
    const response = await fetchFn(url, {
      method: "POST",
      headers: graphAuthHeaders(accessToken),
    });
    if (!response.ok) return false;
    const payload = await readGraphJson(response);
    return payload?.["success"] === true;
  } catch {
    return false;
  }
}
