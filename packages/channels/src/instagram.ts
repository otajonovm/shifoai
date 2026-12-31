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

export interface InstagramGraphFailure {
  status: number | null;
  errorCode: number | null;
  errorSubcode: number | null;
  errorMessage: string;
}

export interface InstagramWebhookSubscribeResult {
  subscribed: boolean;
  error?: string;
  failure?: InstagramGraphFailure;
}

export interface InstagramSubscribedApp {
  id?: string;
  name?: string;
  subscribed_fields?: string[];
}

export interface InstagramSubscribedAppsResult {
  subscribed: boolean;
  apps: InstagramSubscribedApp[];
  error?: string;
  failure?: InstagramGraphFailure;
}

export interface InstagramWebhookSummary {
  object: string | null;
  entryCount: number;
  entryIds: string[];
  messagingCount: number;
  changesCount: number;
  parsedEventCount: number;
}

export interface InstagramGraphDiagnosticError {
  code: number | null;
  error_subcode: number | null;
  message: string;
}

export interface InstagramTokenDebugGranularScope {
  scope: string;
  targetIdsCount: number;
}

export interface InstagramTokenDebugResult {
  ok: boolean;
  isValid: boolean | null;
  type: string | null;
  scopes: string[];
  granularScopes: InstagramTokenDebugGranularScope[];
  expiresAt: string | null;
  dataAccessExpiresAt: string | null;
  error: InstagramGraphDiagnosticError | null;
}

export interface InstagramConversationsCheckResult {
  ok: boolean;
  count: number | null;
  latestUpdatedTime: string | null;
  error: InstagramGraphDiagnosticError | null;
}

export interface InstagramPolledMessage {
  id: string;
  createdTime: Date;
  fromId: string | null;
  fromUsername: string | null;
  fromName: string | null;
  text: string;
}

export interface InstagramConversationsPollResult {
  ok: boolean;
  messages: InstagramPolledMessage[];
  error: InstagramGraphDiagnosticError | null;
}

export const INSTAGRAM_POLL_CONVERSATION_FIELDS =
  "id,updated_time,participants{id,username,name},messages.limit(5){id,created_time,from,message}";
export const INSTAGRAM_POLL_CONVERSATION_FIELDS_FALLBACK =
  "id,updated_time,messages.limit(5){id,created_time,from,message}";

export interface InstagramAccountCheckResult {
  ok: boolean;
  accountType: string | null;
  error: InstagramGraphDiagnosticError | null;
}

export interface InstagramConnectionDiagnostics {
  tokenDebug: InstagramTokenDebugResult;
  conversationsCheck: InstagramConversationsCheckResult;
  accountCheck: InstagramAccountCheckResult;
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

function usableIgAccountId(value: string | null): string | null {
  if (!value || value === "0") return null;
  return value;
}

function collectEntryMessagingItems(entry: Record<string, unknown>): Record<string, unknown>[] {
  const items: Record<string, unknown>[] = [];
  const messaging = Array.isArray(entry["messaging"]) ? entry["messaging"] : [];
  for (const itemValue of messaging) {
    const item = asRecord(itemValue);
    if (item) items.push(item);
  }
  const changes = Array.isArray(entry["changes"]) ? entry["changes"] : [];
  for (const changeValue of changes) {
    const change = asRecord(changeValue);
    if (!change || asString(change["field"]) !== "messages") continue;
    const value = asRecord(change["value"]);
    if (value) items.push(value);
  }
  return items;
}

function parseMessagingItem(
  entryIgAccountId: string | null,
  item: Record<string, unknown>,
): InstagramMessagingEvent {
  const fallbackAccount = usableIgAccountId(entryIgAccountId);
  const message = asRecord(item["message"]);
  if (!message) {
    return { kind: "ignored", igAccountId: fallbackAccount };
  }
  if (message["is_deleted"] === true) {
    return { kind: "ignored", igAccountId: fallbackAccount };
  }
  const senderId = asString(asRecord(item["sender"])?.["id"]);
  const recipientId = asString(asRecord(item["recipient"])?.["id"]);
  const messageId = asString(message["mid"]);
  const text = messageText(message);
  const flaggedSelf = message["is_echo"] === true || message["is_self"] === true;
  const igAccountId =
    fallbackAccount ??
    usableIgAccountId(flaggedSelf ? senderId : recipientId) ??
    usableIgAccountId(flaggedSelf ? recipientId : senderId);
  if (!igAccountId || !senderId || !recipientId || !messageId || !text) {
    return { kind: "ignored", igAccountId };
  }
  const timestamp = asNumber(item["timestamp"]);
  if (flaggedSelf || senderId === igAccountId) {
    return {
      kind: "echo",
      igAccountId,
      senderId,
      recipientId,
      messageId,
      text,
      timestamp,
    };
  }
  return {
    kind: "inbound",
    igAccountId,
    senderId,
    recipientId,
    messageId,
    text,
    timestamp,
  };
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
    const entryIgAccountId = asString(entry["id"]);
    const items = collectEntryMessagingItems(entry);
    if (items.length === 0) {
      events.push({ kind: "ignored", igAccountId: usableIgAccountId(entryIgAccountId) });
      continue;
    }
    for (const item of items) {
      events.push(parseMessagingItem(entryIgAccountId, item));
    }
  }

  return events.length > 0 ? events : [{ kind: "ignored", igAccountId: null }];
}

export function summarizeInstagramWebhook(raw: unknown): InstagramWebhookSummary {
  const payloads = Array.isArray(raw) ? raw : [raw];
  let object: string | null = null;
  let entryCount = 0;
  const entryIds: string[] = [];
  let messagingCount = 0;
  let changesCount = 0;

  for (const payload of payloads) {
    const root = asRecord(payload);
    if (!root) continue;
    object = asString(root["object"]) ?? object;
    const entries = Array.isArray(root["entry"]) ? root["entry"] : [];
    entryCount += entries.length;
    for (const entryValue of entries) {
      const entry = asRecord(entryValue);
      if (!entry) continue;
      const id = asString(entry["id"]);
      if (id) entryIds.push(id);
      messagingCount += Array.isArray(entry["messaging"]) ? entry["messaging"].length : 0;
      changesCount += Array.isArray(entry["changes"]) ? entry["changes"].length : 0;
    }
  }

  return {
    object,
    entryCount,
    entryIds,
    messagingCount,
    changesCount,
    parsedEventCount: parseInstagramWebhook(raw).filter((event) => event.kind !== "ignored").length,
  };
}

function sanitizeGraphText(value: string, secrets: string[]): string {
  let out = value;
  for (const secret of secrets) {
    if (secret && secret.length >= 8) out = out.split(secret).join("[redacted]");
  }
  out = out.replace(/access_token=[^&\s]+/gi, "access_token=[redacted]");
  out = out.replace(/\btoken=[^&\s]+/gi, "token=[redacted]");
  out = out.replace(/Bearer\s+\S+/gi, "Bearer [redacted]");
  return out.slice(0, 400);
}

function readGraphFailure(
  payload: Record<string, unknown> | null,
  status: number | null,
  secrets: string[],
): InstagramGraphFailure {
  const error = asRecord(payload?.["error"]);
  const rawMessage =
    asString(error?.["message"]) ||
    asString(payload?.["error_message"]) ||
    (status != null ? `Graph API request failed (${status})` : "Graph API request failed");
  return {
    status,
    errorCode: asNumber(error?.["code"]),
    errorSubcode: asNumber(error?.["error_subcode"]),
    errorMessage: sanitizeGraphText(rawMessage, secrets),
  };
}

function formatGraphFailure(failure: InstagramGraphFailure): string {
  const parts = [failure.errorMessage];
  if (failure.errorCode != null) parts.push(`code ${failure.errorCode}`);
  if (failure.errorSubcode != null) parts.push(`subcode ${failure.errorSubcode}`);
  return parts.join(" · ");
}

function subscribedFields(value: unknown): string[] {
  if (Array.isArray(value)) return asStringArray(value);
  const raw = asString(value);
  if (!raw) return [];
  return raw
    .split(",")
    .map((field) => field.trim())
    .filter(Boolean);
}

function readSubscribedApps(payload: Record<string, unknown> | null): InstagramSubscribedApp[] {
  const rows = Array.isArray(payload?.["data"]) ? payload["data"] : [];
  const apps: InstagramSubscribedApp[] = [];
  for (const rowValue of rows) {
    const row = asRecord(rowValue);
    if (!row) continue;
    const app: InstagramSubscribedApp = {};
    const id = asString(row["id"]);
    const name = asString(row["name"]);
    const fields = subscribedFields(row["subscribed_fields"]);
    if (id) app.id = id;
    if (name) app.name = name;
    if (fields.length > 0) app.subscribed_fields = fields;
    apps.push(app);
  }
  return apps;
}

function appsIncludeMessages(apps: InstagramSubscribedApp[]): boolean {
  return apps.some((app) => app.subscribed_fields?.includes("messages"));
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
): Promise<InstagramWebhookSubscribeResult> {
  const url = new URL(`${instagramGraphBase(env)}/me/subscribed_apps`);
  url.searchParams.set("subscribed_fields", "messages");
  url.searchParams.set("access_token", accessToken);
  try {
    const response = await fetchFn(url, { method: "POST" });
    const payload = asRecord(await response.json().catch(() => null));
    if (response.ok && payload?.["success"] === true) return { subscribed: true };
    const failure = readGraphFailure(payload, response.status, [accessToken]);
    return { subscribed: false, error: formatGraphFailure(failure), failure };
  } catch {
    const failure = readGraphFailure(null, null, [accessToken]);
    return { subscribed: false, error: formatGraphFailure(failure), failure };
  }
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
  const payload = asRecord(await response.json().catch(() => null));
  if (!response.ok) {
    const failure = readGraphFailure(payload, response.status, [input.accessToken]);
    throw new Error(
      `instagram_send_failed status=${failure.status ?? "unknown"} code=${failure.errorCode ?? "none"} subcode=${failure.errorSubcode ?? "none"} message=${failure.errorMessage}`,
    );
  }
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
): Promise<InstagramWebhookSubscribeResult> {
  const url = new URL(`${facebookGraphBase(env)}/${igAccountId}/subscribed_apps`);
  url.searchParams.set("subscribed_fields", "messages");
  try {
    const response = await fetchFn(url, {
      method: "POST",
      headers: graphAuthHeaders(accessToken),
    });
    const payload = await readGraphJson(response);
    if (response.ok && payload?.["success"] === true) return { subscribed: true };
    const failure = readGraphFailure(payload, response.status, [accessToken]);
    return { subscribed: false, error: formatGraphFailure(failure), failure };
  } catch {
    const failure = readGraphFailure(null, null, [accessToken]);
    return { subscribed: false, error: formatGraphFailure(failure), failure };
  }
}

export async function getInstagramSubscribedApps(
  fetchFn: FetchLike,
  accessToken: string,
  igAccountId: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<InstagramSubscribedAppsResult> {
  const unified = usesInstagramUnifiedLogin(env);
  if (unified && !igAccountId.trim()) {
    const failure = readGraphFailure(null, null, [accessToken]);
    return {
      subscribed: false,
      apps: [],
      error: "Instagram account id is missing",
      failure,
    };
  }
  const url = unified
    ? new URL(`${facebookGraphBase(env)}/${igAccountId}/subscribed_apps`)
    : new URL(`${instagramGraphBase(env)}/me/subscribed_apps`);
  if (!unified) url.searchParams.set("access_token", accessToken);
  try {
    const response = await fetchFn(
      url,
      unified ? { headers: graphAuthHeaders(accessToken) } : undefined,
    );
    const payload = unified
      ? await readGraphJson(response)
      : asRecord(await response.json().catch(() => null));
    if (!response.ok) {
      const failure = readGraphFailure(payload, response.status, [accessToken]);
      return { subscribed: false, apps: [], error: formatGraphFailure(failure), failure };
    }
    const apps = readSubscribedApps(payload);
    return { subscribed: appsIncludeMessages(apps), apps };
  } catch {
    const failure = readGraphFailure(null, null, [accessToken]);
    return { subscribed: false, apps: [], error: formatGraphFailure(failure), failure };
  }
}

function diagnosticError(
  payload: Record<string, unknown> | null,
  status: number | null,
  secrets: string[],
  fallbackMessage: string,
): InstagramGraphDiagnosticError {
  const failure = readGraphFailure(payload, status, secrets);
  return {
    code: failure.errorCode,
    error_subcode: failure.errorSubcode,
    message: failure.errorMessage || fallbackMessage,
  };
}

function unixSecondsToIso(value: unknown): string | null {
  const seconds = asNumber(value);
  if (seconds == null || seconds <= 0) return null;
  const date = new Date(seconds * 1000);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function readGranularScopes(value: unknown): InstagramTokenDebugGranularScope[] {
  if (!Array.isArray(value)) return [];
  const scopes: InstagramTokenDebugGranularScope[] = [];
  for (const item of value) {
    const row = asRecord(item);
    const scope = asString(row?.["scope"]);
    if (!scope) continue;
    scopes.push({
      scope,
      targetIdsCount: asStringArray(row?.["target_ids"]).length,
    });
  }
  return scopes;
}

function emptyTokenDebug(error: InstagramGraphDiagnosticError): InstagramTokenDebugResult {
  return {
    ok: false,
    isValid: null,
    type: null,
    scopes: [],
    granularScopes: [],
    expiresAt: null,
    dataAccessExpiresAt: null,
    error,
  };
}

export async function debugInstagramAccessToken(
  fetchFn: FetchLike,
  input: { accessToken: string; appId: string; appSecret: string },
  env: NodeJS.ProcessEnv = process.env,
): Promise<InstagramTokenDebugResult> {
  const secrets = [input.accessToken, input.appSecret, `${input.appId}|${input.appSecret}`];
  if (!input.appId.trim() || !input.appSecret.trim()) {
    return emptyTokenDebug({
      code: null,
      error_subcode: null,
      message: "META_APP_ID or META_APP_SECRET is not configured",
    });
  }
  try {
    const url = new URL(`${facebookGraphBase(env)}/debug_token`);
    url.searchParams.set("input_token", input.accessToken);
    url.searchParams.set("access_token", `${input.appId}|${input.appSecret}`);
    const response = await fetchFn(url);
    const payload = await readGraphJson(response);
    if (!response.ok) {
      return emptyTokenDebug(
        diagnosticError(payload, response.status, secrets, "debug_token request failed"),
      );
    }
    const data = asRecord(payload?.["data"]);
    if (!data) {
      return emptyTokenDebug(
        diagnosticError(payload, response.status, secrets, "debug_token response was empty"),
      );
    }
    const isValid = data["is_valid"] === true ? true : data["is_valid"] === false ? false : null;
    const tokenError = asRecord(data["error"]);
    return {
      ok: true,
      isValid,
      type: asString(data["type"]),
      scopes: asStringArray(data["scopes"]),
      granularScopes: readGranularScopes(data["granular_scopes"]),
      expiresAt: unixSecondsToIso(data["expires_at"]),
      dataAccessExpiresAt: unixSecondsToIso(data["data_access_expires_at"]),
      error:
        isValid === false
          ? {
              code: asNumber(tokenError?.["code"]),
              error_subcode: asNumber(tokenError?.["error_subcode"]),
              message: sanitizeGraphText(
                asString(tokenError?.["message"]) || "Instagram token is not valid",
                secrets,
              ),
            }
          : null,
    };
  } catch {
    return emptyTokenDebug({
      code: null,
      error_subcode: null,
      message: "debug_token request failed",
    });
  }
}

export async function checkInstagramConversations(
  fetchFn: FetchLike,
  input: { accessToken: string; igAccountId: string },
  env: NodeJS.ProcessEnv = process.env,
): Promise<InstagramConversationsCheckResult> {
  const igAccountId = input.igAccountId.trim();
  if (!igAccountId) {
    return {
      ok: false,
      count: null,
      latestUpdatedTime: null,
      error: { code: null, error_subcode: null, message: "Instagram account id is missing" },
    };
  }
  try {
    const url = new URL(`${facebookGraphBase(env)}/${igAccountId}/conversations`);
    url.searchParams.set("platform", "instagram");
    url.searchParams.set("fields", "id,updated_time");
    url.searchParams.set("limit", "5");
    const response = await fetchFn(url, { headers: graphAuthHeaders(input.accessToken) });
    const payload = await readGraphJson(response);
    if (!response.ok) {
      return {
        ok: false,
        count: null,
        latestUpdatedTime: null,
        error: diagnosticError(
          payload,
          response.status,
          [input.accessToken],
          "conversations request failed",
        ),
      };
    }
    const rows = Array.isArray(payload?.["data"]) ? payload["data"] : [];
    let latestUpdatedTime: string | null = null;
    let latestMs = Number.NEGATIVE_INFINITY;
    for (const rowValue of rows) {
      const updated = asString(asRecord(rowValue)?.["updated_time"]);
      if (!updated) continue;
      const ms = Date.parse(updated);
      if (Number.isNaN(ms)) {
        if (!latestUpdatedTime) latestUpdatedTime = updated;
        continue;
      }
      if (ms >= latestMs) {
        latestMs = ms;
        latestUpdatedTime = new Date(ms).toISOString();
      }
    }
    return {
      ok: true,
      count: rows.length,
      latestUpdatedTime,
      error: null,
    };
  } catch {
    return {
      ok: false,
      count: null,
      latestUpdatedTime: null,
      error: { code: null, error_subcode: null, message: "conversations request failed" },
    };
  }
}

export async function checkInstagramAccount(
  fetchFn: FetchLike,
  input: { accessToken: string; igAccountId: string },
  env: NodeJS.ProcessEnv = process.env,
): Promise<InstagramAccountCheckResult> {
  const igAccountId = input.igAccountId.trim();
  if (!igAccountId) {
    return {
      ok: false,
      accountType: null,
      error: { code: null, error_subcode: null, message: "Instagram account id is missing" },
    };
  }
  try {
    const url = new URL(`${facebookGraphBase(env)}/${igAccountId}`);
    url.searchParams.set("fields", "id,username,name");
    const response = await fetchFn(url, { headers: graphAuthHeaders(input.accessToken) });
    const payload = await readGraphJson(response);
    if (!response.ok) {
      return {
        ok: false,
        accountType: null,
        error: diagnosticError(
          payload,
          response.status,
          [input.accessToken],
          "account request failed",
        ),
      };
    }
    const id = asString(payload?.["id"]);
    if (!id) {
      return {
        ok: false,
        accountType: asString(payload?.["account_type"]),
        error: { code: null, error_subcode: null, message: "account response was empty" },
      };
    }
    return {
      ok: true,
      accountType: asString(payload?.["account_type"]),
      error: null,
    };
  } catch {
    return {
      ok: false,
      accountType: null,
      error: { code: null, error_subcode: null, message: "account request failed" },
    };
  }
}

export async function diagnoseInstagramConnection(
  fetchFn: FetchLike,
  input: {
    accessToken: string;
    igAccountId: string | null;
    appId: string;
    appSecret: string;
  },
  env: NodeJS.ProcessEnv = process.env,
): Promise<InstagramConnectionDiagnostics> {
  const igAccountId = input.igAccountId?.trim() || "";
  const [tokenDebug, conversationsCheck, accountCheck] = await Promise.all([
    debugInstagramAccessToken(
      fetchFn,
      { accessToken: input.accessToken, appId: input.appId, appSecret: input.appSecret },
      env,
    ).catch(() =>
      emptyTokenDebug({
        code: null,
        error_subcode: null,
        message: "debug_token request failed",
      }),
    ),
    checkInstagramConversations(
      fetchFn,
      { accessToken: input.accessToken, igAccountId },
      env,
    ).catch(() => ({
      ok: false,
      count: null,
      latestUpdatedTime: null,
      error: { code: null, error_subcode: null, message: "conversations request failed" },
    })),
    checkInstagramAccount(fetchFn, { accessToken: input.accessToken, igAccountId }, env).catch(
      () => ({
        ok: false,
        accountType: null,
        error: { code: null, error_subcode: null, message: "account request failed" },
      }),
    ),
  ]);
  return { tokenDebug, conversationsCheck, accountCheck };
}

function parseGraphTime(value: unknown): Date | null {
  const raw = asString(value);
  if (raw) {
    const ms = Date.parse(raw);
    if (!Number.isNaN(ms)) return new Date(ms);
  }
  const numeric = asNumber(value);
  if (numeric == null || numeric <= 0) return null;
  const ms = numeric > 1e12 ? numeric : numeric * 1000;
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? null : date;
}

function participantNameMap(
  conversation: Record<string, unknown>,
): Map<string, { username: string | null; name: string | null }> {
  const names = new Map<string, { username: string | null; name: string | null }>();
  const participants = asRecord(conversation["participants"]);
  const rows = Array.isArray(participants?.["data"])
    ? participants["data"]
    : Array.isArray(conversation["participants"])
      ? conversation["participants"]
      : [];
  for (const rowValue of rows) {
    const row = asRecord(rowValue);
    const id = asString(row?.["id"]);
    if (!id) continue;
    names.set(id, {
      username: asString(row?.["username"]),
      name: asString(row?.["name"]),
    });
  }
  return names;
}

function parsePolledMessages(payload: Record<string, unknown> | null): InstagramPolledMessage[] {
  const conversations = Array.isArray(payload?.["data"]) ? payload["data"] : [];
  const messages: InstagramPolledMessage[] = [];
  for (const conversationValue of conversations) {
    const conversation = asRecord(conversationValue);
    if (!conversation) continue;
    const names = participantNameMap(conversation);
    const nested = asRecord(conversation["messages"]);
    const rows = Array.isArray(nested?.["data"])
      ? nested["data"]
      : Array.isArray(conversation["messages"])
        ? conversation["messages"]
        : [];
    for (const rowValue of rows) {
      const row = asRecord(rowValue);
      const id = asString(row?.["id"]);
      const createdTime = parseGraphTime(row?.["created_time"]);
      if (!id || !createdTime) continue;
      const from = asRecord(row?.["from"]);
      const fromId = asString(from?.["id"]);
      const participant = fromId ? names.get(fromId) : undefined;
      messages.push({
        id,
        createdTime,
        fromId,
        fromUsername: asString(from?.["username"]) ?? participant?.username ?? null,
        fromName: asString(from?.["name"]) ?? participant?.name ?? null,
        text: asString(row?.["message"]) ?? "",
      });
    }
  }
  return messages;
}

function shouldFallbackConversationFields(error: InstagramGraphDiagnosticError): boolean {
  if (error.code === 100) return true;
  const message = error.message.toLowerCase();
  return (
    message.includes("participants") ||
    message.includes("nonexisting field") ||
    message.includes("unknown field") ||
    message.includes("tried accessing")
  );
}

async function requestInstagramConversations(
  fetchFn: FetchLike,
  input: { accessToken: string; igAccountId: string; fields: string },
  env: NodeJS.ProcessEnv,
): Promise<{
  ok: boolean;
  payload: Record<string, unknown> | null;
  error: InstagramGraphDiagnosticError | null;
}> {
  const url = new URL(`${facebookGraphBase(env)}/${input.igAccountId}/conversations`);
  url.searchParams.set("platform", "instagram");
  url.searchParams.set("fields", input.fields);
  url.searchParams.set("limit", "10");
  const response = await fetchFn(url, { headers: graphAuthHeaders(input.accessToken) });
  const payload = await readGraphJson(response);
  if (!response.ok) {
    return {
      ok: false,
      payload,
      error: diagnosticError(
        payload,
        response.status,
        [input.accessToken],
        "conversations request failed",
      ),
    };
  }
  return { ok: true, payload, error: null };
}

export async function fetchInstagramConversationMessages(
  fetchFn: FetchLike,
  input: { accessToken: string; igAccountId: string },
  env: NodeJS.ProcessEnv = process.env,
): Promise<InstagramConversationsPollResult> {
  const igAccountId = input.igAccountId.trim();
  if (!igAccountId) {
    return {
      ok: false,
      messages: [],
      error: { code: null, error_subcode: null, message: "Instagram account id is missing" },
    };
  }
  try {
    const primary = await requestInstagramConversations(
      fetchFn,
      {
        accessToken: input.accessToken,
        igAccountId,
        fields: INSTAGRAM_POLL_CONVERSATION_FIELDS,
      },
      env,
    );
    const result =
      !primary.ok && primary.error && shouldFallbackConversationFields(primary.error)
        ? await requestInstagramConversations(
            fetchFn,
            {
              accessToken: input.accessToken,
              igAccountId,
              fields: INSTAGRAM_POLL_CONVERSATION_FIELDS_FALLBACK,
            },
            env,
          )
        : primary;
    if (!result.ok) {
      return {
        ok: false,
        messages: [],
        error: result.error ?? {
          code: null,
          error_subcode: null,
          message: "conversations request failed",
        },
      };
    }
    return { ok: true, messages: parsePolledMessages(result.payload), error: null };
  } catch {
    return {
      ok: false,
      messages: [],
      error: { code: null, error_subcode: null, message: "conversations request failed" },
    };
  }
}

export function sanitizeInstagramLogMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : "unknown_error";
  return sanitizeGraphText(raw, []).slice(0, 240);
}
