import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { openTotpSecret, sealTotpSecret } from "./totp-secret.js";

it("seals a TOTP secret so the stored string is not the secret", () => {
  const key = randomBytes(32);
  const secret = "JBSWY3DPEHPK3PXP";
  const sealed = sealTotpSecret(secret, key);
  expect(sealed).not.toContain(secret);
  expect(openTotpSecret(sealed, key)).toBe(secret);
});
