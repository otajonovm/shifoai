import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { INSTAGRAM_WEBHOOK_PATH } from "@shifoai/channels";

export const INSTAGRAM_OAUTH_TTL_MS = 10 * 60 * 1000;
export const INSTAGRAM_CALLBACK_PATH = "/api/v1/channels/instagram/callback";

export interface InstagramOAuthState {
  clinicId: string;
  nonce: string;
  exp: number;
}

function stateSecret(env: NodeJS.ProcessEnv = process.env): string {
  return env["JWT_ACCESS_SECRET"]?.trim() || env["META_APP_SECRET"]?.trim() || "";
}

function encode(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function decode(value: string): string {
  return Buffer.from(value, "base64url").toString("utf8");
}

export function signInstagramOAuthState(
  clinicId: string,
  env: NodeJS.ProcessEnv = process.env,
  now = Date.now(),
): string {
  const secret = stateSecret(env);
  if (!secret) {
    throw new Error("oauth_state_unconfigured");
  }
  const payload: InstagramOAuthState = {
    clinicId,
    nonce: randomBytes(16).toString("base64url"),
    exp: now + INSTAGRAM_OAUTH_TTL_MS,
  };
  const body = encode(JSON.stringify(payload));
  const sig = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyInstagramOAuthState(
  state: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
  now = Date.now(),
): InstagramOAuthState | null {
  const secret = stateSecret(env);
  if (!secret || !state) return null;
  const [body, sig] = state.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", secret).update(body).digest("base64url");
  const left = Buffer.from(sig);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  try {
    const parsed = JSON.parse(decode(body)) as Partial<InstagramOAuthState>;
    if (
      typeof parsed.clinicId !== "string" ||
      parsed.clinicId.trim().length === 0 ||
      typeof parsed.nonce !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.exp <= now) return null;
    return { clinicId: parsed.clinicId, nonce: parsed.nonce, exp: parsed.exp };
  } catch {
    return null;
  }
}

export function readMetaAppConfig(env: NodeJS.ProcessEnv = process.env): {
  configured: boolean;
  appId: string;
  appSecret: string;
  verifyToken: string;
  loginConfigId: string;
  unifiedLogin: boolean;
} {
  const appId = env["META_APP_ID"]?.trim() || "";
  const appSecret = env["META_APP_SECRET"]?.trim() || "";
  const verifyToken = env["META_WEBHOOK_VERIFY_TOKEN"]?.trim() || "";
  const loginConfigId = env["META_LOGIN_CONFIG_ID"]?.trim() || "";
  return {
    configured: Boolean(appId && appSecret),
    appId,
    appSecret,
    verifyToken,
    loginConfigId,
    unifiedLogin: Boolean(loginConfigId),
  };
}

export function apiPublicBase(env: NodeJS.ProcessEnv = process.env): string | null {
  const explicit = env["PUBLIC_API_URL"]?.trim() || env["API_PUBLIC_URL"]?.trim();
  if (explicit) return explicit.replace(/\/$/, "");
  if (env["NODE_ENV"] === "production") return null;
  const port = env["API_PORT"]?.trim() || "4000";
  return `http://localhost:${port}`;
}

export function instagramRedirectUri(env: NodeJS.ProcessEnv = process.env): string {
  const override = env["INSTAGRAM_REDIRECT_URI"]?.trim();
  if (override) return override;
  const base = apiPublicBase(env);
  if (base) return `${base}${INSTAGRAM_CALLBACK_PATH}`;
  return INSTAGRAM_CALLBACK_PATH;
}

export function instagramWebhookUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const base = apiPublicBase(env);
  if (!base) return null;
  return `${base}${INSTAGRAM_WEBHOOK_PATH}`;
}

export function webAppBase(env: NodeJS.ProcessEnv = process.env): string {
  return (
    env["WEB_APP_URL"]?.trim() ||
    env["FRONTEND_URL"]?.trim() ||
    env["WEB_ORIGIN"]?.trim() ||
    "http://localhost:3000"
  ).replace(/\/$/, "");
}

export function instagramSettingsRedirect(query: Record<string, string>, env?: NodeJS.ProcessEnv): string {
  const url = new URL("/settings/instagram", `${webAppBase(env)}/`);
  for (const [key, value] of Object.entries(query)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

export function readDataEncryptionKey(env: NodeJS.ProcessEnv = process.env): Uint8Array | null {
  const raw = env["DATA_ENCRYPTION_KEY"]?.trim();
  if (!raw) return null;
  const key = Buffer.from(raw, "base64");
  return key.byteLength === 32 ? key : null;
}

export function sanitizeInstagramOAuthError(code: string | undefined): string {
  const allowed = new Set([
    "access_denied",
    "invalid_state",
    "not_configured",
    "token_exchange_failed",
    "profile_failed",
    "account_in_use",
    "encryption_unconfigured",
    "oauth_failed",
  ]);
  if (code && allowed.has(code)) return code;
  return "oauth_failed";
}
