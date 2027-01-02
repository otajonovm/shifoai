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

it("signs and verifies an admin access token", async () => {
  process.env["JWT_ACCESS_SECRET"] = "test-secret-at-least-16";
  const jwt = new JwtService();
  const { token } = await jwt.signAdminAccess({ sub: "admin01" });
  const claims = await jwt.verifyAdminAccess(token);
  expect(claims).toEqual({
    sub: "admin01",
    role: "SUPER_ADMIN",
    amr: "password_totp",
    aud: "admin",
  });
});

it("rejects a tenant token on the admin verifier and an admin token on the tenant verifier", async () => {
  process.env["JWT_ACCESS_SECRET"] = "test-secret-at-least-16";
  const jwt = new JwtService();
  const tenant = await jwt.signTenantAccess({
    sub: "user01aziz",
    clinicId: "clinic01nur",
    role: "OWNER",
  });
  const admin = await jwt.signAdminAccess({ sub: "admin01" });
  await expect(jwt.verifyAdminAccess(tenant.token)).rejects.toThrow();
  await expect(jwt.verifyTenantAccess(admin.token)).rejects.toThrow();
});
