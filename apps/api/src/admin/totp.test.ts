import { describe, expect, it } from "vitest";
import { generateTotpCode, generateTotpSecret, verifyTotpCode } from "./totp.js";

describe("admin TOTP", () => {
  it("accepts the current code and rejects a wrong code", () => {
    const secret = generateTotpSecret();
    const code = generateTotpCode(secret);
    expect(verifyTotpCode(secret, code)).toBe(true);
    expect(verifyTotpCode(secret, "000000")).toBe(false);
  });
});
