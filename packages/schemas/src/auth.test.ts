import { describe, expect, it } from "vitest";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  adminAccessClaims,
  adminJwtPayloadSchema,
  parseAccessTokenClaims,
  PASSWORD_HASH_ALGORITHM,
  ADMIN_REFRESH_COOKIE_POLICY,
  REFRESH_COOKIE_POLICY,
  TELEGRAM_INIT_DATA_MAX_AGE_SECONDS,
  tenantAccessClaims,
  tenantJwtPayloadSchema,
} from "./auth.js";

describe("access token claims", () => {
  it("issues a tenant payload with a clinic and a 15 minute lifetime", () => {
    const claims = tenantAccessClaims({
      sub: "user_1",
      clinicId: "clinic01",
      role: "OWNER",
      amr: "tg",
    });
    expect(claims).toEqual({
      sub: "user_1",
      clinic_id: "clinic01",
      role: "OWNER",
      amr: "tg",
      aud: "tenant",
    });
    expect(ACCESS_TOKEN_TTL_SECONDS).toBe(900);
    expect(TELEGRAM_INIT_DATA_MAX_AGE_SECONDS).toBe(3600);
    expect(PASSWORD_HASH_ALGORITHM).toBe("argon2id");
  });

  it("issues an admin payload without a clinic id", () => {
    const claims = adminAccessClaims({ sub: "admin_1" });
    expect(claims).toEqual({
      sub: "admin_1",
      role: "SUPER_ADMIN",
      amr: "password_totp",
      aud: "admin",
    });
    expect("clinic_id" in claims).toBe(false);
  });

  it("rejects a tenant role of SUPER_ADMIN and an admin token that carries a clinic", () => {
    expect(() =>
      tenantJwtPayloadSchema.parse({
        sub: "user_1",
        clinic_id: "clinic01",
        role: "SUPER_ADMIN",
        amr: "password",
        aud: "tenant",
      }),
    ).toThrow();
    expect(() =>
      adminJwtPayloadSchema.parse({
        sub: "admin_1",
        role: "SUPER_ADMIN",
        amr: "password_totp",
        aud: "admin",
        clinic_id: "clinic01",
      }),
    ).toThrow();
    expect(() =>
      adminJwtPayloadSchema.parse({
        sub: "admin_1",
        role: "SUPER_ADMIN",
        amr: "password",
        aud: "admin",
      }),
    ).toThrow();
  });

  it("parses the two audiences as different payloads", () => {
    const tenant = parseAccessTokenClaims(
      tenantAccessClaims({
        sub: "user_1",
        clinicId: "clinic01",
        role: "DOCTOR",
        amr: "password",
      }),
    );
    const admin = parseAccessTokenClaims(adminAccessClaims({ sub: "admin_1" }));
    expect(tenant.aud).toBe("tenant");
    expect(admin.aud).toBe("admin");
    if (tenant.aud === "tenant") {
      expect(tenant.clinic_id).toBe("clinic01");
    }
  });

  it("locks the refresh cookie to httpOnly, Secure, SameSite=Strict, and auth path", () => {
    expect(REFRESH_COOKIE_POLICY).toEqual({
      name: "shifo_refresh",
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      path: "/api/v1/auth",
    });
  });

  it("scopes the admin refresh cookie separately from the tenant cookie", () => {
    expect(ADMIN_REFRESH_COOKIE_POLICY).toEqual({
      name: "shifo_admin_refresh",
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      path: "/api/v1/admin/auth",
    });
    expect(ADMIN_REFRESH_COOKIE_POLICY.name).not.toBe(REFRESH_COOKIE_POLICY.name);
    expect(ADMIN_REFRESH_COOKIE_POLICY.path).not.toBe(REFRESH_COOKIE_POLICY.path);
  });
});
