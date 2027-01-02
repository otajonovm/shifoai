import { Injectable } from "@nestjs/common";
import { SignJWT, jwtVerify } from "jose";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  adminAccessClaims,
  adminJwtPayloadSchema,
  tenantAccessClaims,
  tenantJwtPayloadSchema,
  type AdminJwtPayload,
  type ClinicRole,
  type TenantJwtPayload,
} from "@shifoai/schemas";

@Injectable()
export class JwtService {
  private secret(): Uint8Array {
    const value = process.env["JWT_ACCESS_SECRET"];
    if (!value || value.length < 16) {
      throw new Error("JWT_ACCESS_SECRET is required");
    }
    return new TextEncoder().encode(value);
  }

  async signTenantAccess(input: {
    sub: string;
    clinicId: string;
    role: ClinicRole;
    amr?: "password" | "tg" | "google" | "telegram_login";
  }): Promise<{ token: string; expiresIn: number }> {
    const claims = tenantAccessClaims({
      sub: input.sub,
      clinicId: input.clinicId,
      role: input.role,
      amr: input.amr ?? "password",
    });
    const token = await new SignJWT({
      clinic_id: claims.clinic_id,
      role: claims.role,
      amr: claims.amr,
    })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(claims.sub)
      .setAudience(claims.aud)
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
      .sign(this.secret());
    return { token, expiresIn: ACCESS_TOKEN_TTL_SECONDS };
  }

  async verifyTenantAccess(token: string): Promise<TenantJwtPayload> {
    const { payload } = await jwtVerify(token, this.secret(), {
      audience: "tenant",
      algorithms: ["HS256"],
    });
    return tenantJwtPayloadSchema.parse({
      sub: payload.sub,
      clinic_id: payload["clinic_id"],
      role: payload["role"],
      amr: payload["amr"],
      aud: payload.aud,
    });
  }

  async signAdminAccess(input: { sub: string }): Promise<{ token: string; expiresIn: number }> {
    const claims = adminAccessClaims({ sub: input.sub });
    const token = await new SignJWT({
      role: claims.role,
      amr: claims.amr,
    })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(claims.sub)
      .setAudience(claims.aud)
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
      .sign(this.secret());
    return { token, expiresIn: ACCESS_TOKEN_TTL_SECONDS };
  }

  async verifyAdminAccess(token: string): Promise<AdminJwtPayload> {
    const { payload } = await jwtVerify(token, this.secret(), {
      audience: "admin",
      algorithms: ["HS256"],
    });
    return adminJwtPayloadSchema.parse({
      sub: payload.sub,
      role: payload["role"],
      amr: payload["amr"],
      aud: payload.aud,
    });
  }
}
