import { describe, expect, it } from "vitest";
import { createPkcePair, googleRedirectUri, safeWebRedirect } from "./google-oauth.js";

describe("google oauth helpers", () => {
  it("builds an S256 PKCE pair", () => {
    const pair = createPkcePair();
    expect(pair.verifier.length).toBeGreaterThan(20);
    expect(pair.challenge.length).toBeGreaterThan(20);
    expect(pair.challenge).not.toBe(pair.verifier);
  });

  it("uses PUBLIC_API_URL for the callback redirect", () => {
    expect(googleRedirectUri({ PUBLIC_API_URL: "https://shifoai.vercel.app" })).toBe(
      "https://shifoai.vercel.app/api/v1/auth/google/callback",
    );
  });

  it("rejects open redirects", () => {
    const url = safeWebRedirect("https://evil.example/phish", { error: "oauth_failed" }, {
      WEB_APP_URL: "https://shifoai.vercel.app",
    });
    expect(url.startsWith("https://shifoai.vercel.app/login")).toBe(true);
    expect(url).not.toContain("evil.example");
  });
});
