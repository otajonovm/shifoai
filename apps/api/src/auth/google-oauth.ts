import { createHash, randomBytes } from "node:crypto";

export const GOOGLE_OAUTH_TTL_SECONDS = 10 * 60;
export const GOOGLE_CALLBACK_PATH = "/api/v1/auth/google/callback";
export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
export const GOOGLE_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

export interface GoogleOAuthConfig {
  configured: boolean;
  clientId: string;
  clientSecret: string;
}

export function readGoogleOAuthConfig(env: NodeJS.ProcessEnv = process.env): GoogleOAuthConfig {
  const clientId = env["GOOGLE_OAUTH_CLIENT_ID"]?.trim() || "";
  const clientSecret = env["GOOGLE_OAUTH_CLIENT_SECRET"]?.trim() || "";
  return {
    configured: Boolean(clientId && clientSecret),
    clientId,
    clientSecret,
  };
}

export function apiPublicBase(env: NodeJS.ProcessEnv = process.env): string | null {
  const explicit = env["PUBLIC_API_URL"]?.trim() || env["API_PUBLIC_URL"]?.trim();
  if (explicit) return explicit.replace(/\/$/, "");
  if (env["NODE_ENV"] === "production") return null;
  const port = env["API_PORT"]?.trim() || "4000";
  return `http://localhost:${port}`;
}

export function googleRedirectUri(env: NodeJS.ProcessEnv = process.env): string | null {
  const base = apiPublicBase(env);
  if (!base) return null;
  return `${base}${GOOGLE_CALLBACK_PATH}`;
}

export function webAppBase(env: NodeJS.ProcessEnv = process.env): string {
  return (
    env["WEB_APP_URL"]?.trim() ||
    env["FRONTEND_URL"]?.trim() ||
    env["WEB_ORIGIN"]?.trim() ||
    "http://localhost:3000"
  ).replace(/\/$/, "");
}

export function safeWebRedirect(path: string, query: Record<string, string>, env?: NodeJS.ProcessEnv): string {
  const allowed = path === "/login" || path === "/settings/security" ? path : "/login";
  const url = new URL(allowed, `${webAppBase(env)}/`);
  for (const [key, value] of Object.entries(query)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export function randomOAuthValue(): string {
  return randomBytes(24).toString("base64url");
}

export function googleAuthorizeUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
  nonce: string;
  challenge: string;
}): string {
  const url = new URL(GOOGLE_AUTH_URL);
  url.searchParams.set("client_id", input.clientId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", input.state);
  url.searchParams.set("nonce", input.nonce);
  url.searchParams.set("code_challenge", input.challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}
