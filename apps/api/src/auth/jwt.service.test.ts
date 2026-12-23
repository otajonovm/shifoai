import { afterEach, expect, it } from "vitest";
import { JwtService } from "./jwt.service.js";

afterEach(() => {
  delete process.env["JWT_ACCESS_SECRET"];
});

it("signs and verifies a tenant access token", async () => {
  process.env["JWT_ACCESS_SECRET"] = "test-secret-at-least-16";
  const jwt = new JwtService();
  const { token, expiresIn } = await jwt.signTenantAccess({
    sub: "user01aziz",
    clinicId: "clinic01nur",
    role: "OWNER",
  });
  expect(expiresIn).toBe(900);
  const claims = await jwt.verifyTenantAccess(token);
  expect(claims).toMatchObject({
    sub: "user01aziz",
    clinic_id: "clinic01nur",
    role: "OWNER",
    amr: "password",
    aud: "tenant",
  });
});

it("signs a Mini App tenant token with amr tg", async () => {
  process.env["JWT_ACCESS_SECRET"] = "test-secret-at-least-16";
  const jwt = new JwtService();
  const { token } = await jwt.signTenantAccess({
    sub: "user01aziz",
    clinicId: "clinic01nur",
    role: "OWNER",
    amr: "tg",
  });
  const claims = await jwt.verifyTenantAccess(token);
  expect(claims.amr).toBe("tg");
  expect(claims.aud).toBe("tenant");
});
