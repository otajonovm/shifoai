import {
  createRemoteJWKSet,
  jwtVerify,
  type CryptoKey,
  type JWTPayload,
  type JWTVerifyGetKey,
} from "jose";
import { GOOGLE_ISSUERS, GOOGLE_JWKS_URL } from "./google-oauth.js";

export class GoogleIdTokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GoogleIdTokenError";
  }
}

export interface GoogleIdentity {
  sub: string;
  email: string;
  emailVerified: boolean;
}

export type GoogleJwks = ReturnType<typeof createRemoteJWKSet>;

let remoteJwks: GoogleJwks | null = null;

export function googleRemoteJwks(): GoogleJwks {
  if (!remoteJwks) {
    remoteJwks = createRemoteJWKSet(new URL(GOOGLE_JWKS_URL));
  }
  return remoteJwks;
}

function readEmailVerified(value: unknown): boolean {
  return value === true || value === "true";
}

export async function verifyGoogleIdToken(input: {
  idToken: string;
  audience: string;
  nonce: string;
  jwks?: GoogleJwks | JWTVerifyGetKey | CryptoKey;
  now?: Date;
}): Promise<GoogleIdentity> {
  const key = input.jwks ?? googleRemoteJwks();
  let payload: JWTPayload;
  try {
    const options = {
      audience: input.audience,
      clockTolerance: 30,
      currentDate: input.now,
    };
    const verified =
      typeof key === "function"
        ? await jwtVerify(input.idToken, key, options)
        : await jwtVerify(input.idToken, key as CryptoKey, options);
    payload = verified.payload;
  } catch {
    throw new GoogleIdTokenError("Invalid Google ID token");
  }

  const issuer = typeof payload.iss === "string" ? payload.iss : "";
  if (!GOOGLE_ISSUERS.has(issuer)) {
    throw new GoogleIdTokenError("Invalid Google ID token issuer");
  }
  if (typeof payload.exp !== "number") {
    throw new GoogleIdTokenError("Invalid Google ID token expiry");
  }
  const nowSeconds = Math.floor((input.now ?? new Date()).getTime() / 1000);
  if (payload.exp <= nowSeconds) {
    throw new GoogleIdTokenError("Google ID token expired");
  }
  if (payload["nonce"] !== input.nonce) {
    throw new GoogleIdTokenError("Invalid Google ID token nonce");
  }
  const sub = typeof payload.sub === "string" ? payload.sub.trim() : "";
  const email = typeof payload["email"] === "string" ? payload["email"].trim().toLowerCase() : "";
  if (!sub || !email) {
    throw new GoogleIdTokenError("Google ID token is missing identity");
  }
  return {
    sub,
    email,
    emailVerified: readEmailVerified(payload["email_verified"]),
  };
}
