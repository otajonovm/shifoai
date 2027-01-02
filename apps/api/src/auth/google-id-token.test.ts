import { SignJWT, exportJWK, generateKeyPair } from "jose";
import { describe, expect, it } from "vitest";
import { GoogleIdTokenError, verifyGoogleIdToken } from "./google-id-token.js";

async function signedToken(claims: Record<string, unknown>, audience = "google-client") {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const token = await new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: "test" })
    .setIssuer(typeof claims["iss"] === "string" ? claims["iss"] : "https://accounts.google.com")
    .setAudience(audience)
    .setSubject(typeof claims["sub"] === "string" ? claims["sub"] : "google-sub-1")
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(privateKey);
  return { token, publicKey, jwk: await exportJWK(publicKey) };
}

describe("verifyGoogleIdToken", () => {
  it("accepts a valid token with matching audience, nonce, and verified email", async () => {
    const { token, publicKey } = await signedToken({
      nonce: "nonce-1",
      email: "Doctor@Shifoai.uz",
      email_verified: true,
    });
    await expect(
      verifyGoogleIdToken({
        idToken: token,
        audience: "google-client",
        nonce: "nonce-1",
        jwks: publicKey,
      }),
    ).resolves.toEqual({
      sub: "google-sub-1",
      email: "doctor@shifoai.uz",
      emailVerified: true,
    });
  });

  it("rejects a token with the wrong audience", async () => {
    const { token, publicKey } = await signedToken(
      { nonce: "nonce-1", email: "doctor@shifoai.uz", email_verified: true },
      "other-client",
    );
    await expect(
      verifyGoogleIdToken({
        idToken: token,
        audience: "google-client",
        nonce: "nonce-1",
        jwks: publicKey,
      }),
    ).rejects.toBeInstanceOf(GoogleIdTokenError);
  });

  it("keeps emailVerified false when Google has not verified the address", async () => {
    const { token, publicKey } = await signedToken({
      nonce: "nonce-1",
      email: "doctor@shifoai.uz",
      email_verified: false,
    });
    await expect(
      verifyGoogleIdToken({
        idToken: token,
        audience: "google-client",
        nonce: "nonce-1",
        jwks: publicKey,
      }),
    ).resolves.toMatchObject({ emailVerified: false });
  });
});
