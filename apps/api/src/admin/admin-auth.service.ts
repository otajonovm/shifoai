import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import QRCode from "qrcode";
import type { PrismaClient } from "@shifoai/db";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  ADMIN_REFRESH_COOKIE_POLICY,
  type AdminPasswordLoginResponse,
  type AdminSession,
  type AdminUser,
} from "@shifoai/schemas";
import { PRISMA } from "../common/prisma.module.js";
import { decideRefresh } from "../auth/refresh-token.js";
import { JwtService } from "../auth/jwt.service.js";
import { LoginLockoutService } from "../auth/login-lockout.service.js";
import { PasswordService } from "../auth/password.service.js";
import { openTotpSecret, sealTotpSecret } from "../auth/totp-secret.js";
import { readAdminEncryptionKey } from "./crypto-key.js";
import { generateTotpSecret, totpOtpauthUrl, verifyTotpCode } from "./totp.js";

const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const CHALLENGE_TTL_MS = 10 * 60 * 1000;

type AdminLookupRow = {
  id: string;
  email: string;
  full_name: string;
  password_hash: string;
  totp_secret_enc: string | null;
  totp_enabled: boolean;
};

type AdminIdRow = {
  id: string;
  email: string;
  full_name: string;
  totp_secret_enc: string | null;
  totp_enabled: boolean;
};

type ChallengeRow = {
  id: string;
  admin_id: string;
  purpose: string;
  expires_at: Date;
};

type RefreshRow = {
  id: string;
  admin_id: string;
  family_id: string;
  replaced_by_id: string | null;
  revoked_at: Date | null;
  expires_at: Date;
};

function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

function toAdminUser(row: { id: string; email: string; full_name: string }): AdminUser {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: "SUPER_ADMIN",
  };
}

@Injectable()
export class AdminAuthService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly passwords: PasswordService,
    private readonly jwt: JwtService,
    private readonly lockout: LoginLockoutService,
  ) {}

  refreshCookieOptions(): {
    name: string;
    httpOnly: boolean;
    secure: boolean;
    sameSite: "strict";
    path: string;
    maxAge: number;
  } {
    return {
      name: ADMIN_REFRESH_COOKIE_POLICY.name,
      httpOnly: ADMIN_REFRESH_COOKIE_POLICY.httpOnly,
      secure: process.env["NODE_ENV"] === "production",
      sameSite: ADMIN_REFRESH_COOKIE_POLICY.sameSite,
      path: ADMIN_REFRESH_COOKIE_POLICY.path,
      maxAge: REFRESH_TTL_MS,
    };
  }

  async loginPassword(
    email: string,
    password: string,
    ip?: string,
  ): Promise<AdminPasswordLoginResponse> {
    const identifier = `admin:${email.trim().toLowerCase()}`;
    if (await this.lockout.isLocked(identifier, ip)) {
      throw new HttpException("Too many login attempts", HttpStatus.TOO_MANY_REQUESTS);
    }

    const rows = await this.prisma.$queryRaw<AdminLookupRow[]>`
      SELECT * FROM admin_lookup_by_email(${email.trim().toLowerCase()})
    `;
    const admin = rows[0];
    const matches = admin ? await this.passwords.verify(password, admin.password_hash) : false;
    if (!admin || !matches) {
      await this.lockout.registerFailure(identifier, ip);
      throw new UnauthorizedException("Invalid credentials");
    }

    await this.lockout.clear(identifier);
    const purpose = admin.totp_enabled && admin.totp_secret_enc ? "totp" : "enroll";
    const challengeToken = await this.issueChallenge(admin.id, purpose);
    return purpose === "totp"
      ? { status: "totp_required", challengeToken }
      : { status: "enroll_required", challengeToken };
  }

  async startEnrollment(challengeToken: string): Promise<{
    challengeToken: string;
    secret: string;
    otpauthUrl: string;
    qrDataUrl: string;
  }> {
    const challenge = await this.peekChallenge(challengeToken, "enroll");
    const admin = await this.lookupById(challenge.admin_id);
    if (!admin) {
      throw new UnauthorizedException();
    }
    const secret = generateTotpSecret();
    const sealed = sealTotpSecret(secret, readAdminEncryptionKey());
    await this.prisma.$executeRaw`SELECT admin_set_totp(${admin.id}, ${sealed}, ${false})`;
    const otpauthUrl = totpOtpauthUrl(admin.email, secret);
    const qrDataUrl = await QRCode.toDataURL(otpauthUrl, { margin: 1, width: 192 });
    return { challengeToken, secret, otpauthUrl, qrDataUrl };
  }

  async confirmEnrollment(
    challengeToken: string,
    totpCode: string,
  ): Promise<AdminSession & { refreshToken: string }> {
    const challenge = await this.consumeChallenge(challengeToken, "enroll");
    const admin = await this.lookupById(challenge.admin_id);
    if (!admin?.totp_secret_enc) {
      throw new UnauthorizedException();
    }
    const secret = openTotpSecret(admin.totp_secret_enc, readAdminEncryptionKey());
    if (!verifyTotpCode(secret, totpCode)) {
      throw new UnauthorizedException("Invalid credentials");
    }
    await this.prisma.$executeRaw`SELECT admin_set_totp(${admin.id}, ${admin.totp_secret_enc}, ${true})`;
    return this.issueSession(admin);
  }

  async verifyTotp(
    challengeToken: string,
    totpCode: string,
  ): Promise<AdminSession & { refreshToken: string }> {
    const challenge = await this.consumeChallenge(challengeToken, "totp");
    const admin = await this.lookupById(challenge.admin_id);
    if (!admin?.totp_enabled || !admin.totp_secret_enc) {
      throw new UnauthorizedException();
    }
    const secret = openTotpSecret(admin.totp_secret_enc, readAdminEncryptionKey());
    if (!verifyTotpCode(secret, totpCode)) {
      throw new UnauthorizedException("Invalid credentials");
    }
    return this.issueSession(admin);
  }

  async refresh(rawRefreshToken: string | undefined): Promise<AdminSession & { refreshToken: string }> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException();
    }
    const found = await this.prisma.$queryRaw<RefreshRow[]>`
      SELECT * FROM admin_lookup_refresh(${hashToken(rawRefreshToken)})
    `;
    const existing = found[0];
    if (!existing) {
      throw new UnauthorizedException();
    }
    const decision = decideRefresh(
      {
        familyId: existing.family_id,
        expiresAt: existing.expires_at,
        revokedAt: existing.revoked_at,
        replacedById: existing.replaced_by_id,
      },
      new Date(),
    );
    if (decision === "reuse") {
      await this.prisma.$executeRaw`SELECT admin_revoke_refresh_family(${existing.family_id})`;
      throw new UnauthorizedException();
    }
    if (decision === "expired") {
      throw new UnauthorizedException();
    }

    const nextRaw = randomBytes(32).toString("base64url");
    const nextId = randomUUID();
    const rotated = await this.prisma.$queryRaw<Array<{ admin_id: string }>>`
      SELECT * FROM admin_rotate_refresh(
        ${existing.id},
        ${nextId},
        ${hashToken(nextRaw)},
        ${new Date(Date.now() + REFRESH_TTL_MS)}
      )
    `;
    const adminId = rotated[0]?.admin_id;
    if (!adminId) {
      throw new UnauthorizedException();
    }
    const admin = await this.lookupById(adminId);
    if (!admin) {
      throw new UnauthorizedException();
    }
    const access = await this.jwt.signAdminAccess({ sub: admin.id });
    return {
      accessToken: access.token,
      expiresIn: access.expiresIn,
      admin: toAdminUser(admin),
      refreshToken: nextRaw,
    };
  }

  async logout(rawRefreshToken: string | undefined): Promise<{ ok: true }> {
    if (!rawRefreshToken) {
      return { ok: true };
    }
    const found = await this.prisma.$queryRaw<RefreshRow[]>`
      SELECT * FROM admin_lookup_refresh(${hashToken(rawRefreshToken)})
    `;
    const existing = found[0];
    if (existing) {
      await this.prisma.$executeRaw`SELECT admin_revoke_refresh_family(${existing.family_id})`;
    }
    return { ok: true };
  }

  async me(adminId: string): Promise<{ admin: AdminUser }> {
    const admin = await this.lookupById(adminId);
    if (!admin) {
      throw new UnauthorizedException();
    }
    return { admin: toAdminUser(admin) };
  }

  private async lookupById(id: string): Promise<AdminIdRow | undefined> {
    const rows = await this.prisma.$queryRaw<AdminIdRow[]>`
      SELECT * FROM admin_lookup_by_id(${id})
    `;
    return rows[0];
  }

  private async issueChallenge(adminId: string, purpose: "totp" | "enroll"): Promise<string> {
    const raw = randomBytes(32).toString("base64url");
    await this.prisma.$executeRaw`
      SELECT admin_insert_challenge(
        ${randomUUID()},
        ${adminId},
        ${hashToken(raw)},
        ${purpose},
        ${new Date(Date.now() + CHALLENGE_TTL_MS)}
      )
    `;
    return raw;
  }

  private async consumeChallenge(
    raw: string,
    purpose: "totp" | "enroll",
  ): Promise<ChallengeRow> {
    const rows = await this.prisma.$queryRaw<ChallengeRow[]>`
      SELECT * FROM admin_consume_challenge(${hashToken(raw)})
    `;
    const challenge = rows[0];
    if (!challenge || challenge.purpose !== purpose || challenge.expires_at.getTime() <= Date.now()) {
      throw new UnauthorizedException();
    }
    return challenge;
  }

  private async peekChallenge(raw: string, purpose: "totp" | "enroll"): Promise<ChallengeRow> {
    // Enrollment start must keep the same challenge so confirm can consume it.
    const rows = await this.prisma.$queryRaw<ChallengeRow[]>`
      SELECT * FROM admin_lookup_challenge(${hashToken(raw)})
    `;
    const challenge = rows[0];
    if (!challenge || challenge.purpose !== purpose || challenge.expires_at.getTime() <= Date.now()) {
      throw new UnauthorizedException();
    }
    return challenge;
  }

  private async issueSession(
    admin: AdminIdRow,
  ): Promise<AdminSession & { refreshToken: string }> {
    const access = await this.jwt.signAdminAccess({ sub: admin.id });
    const refreshToken = randomBytes(32).toString("base64url");
    await this.prisma.$executeRaw`
      SELECT admin_insert_refresh(
        ${randomUUID()},
        ${admin.id},
        ${hashToken(refreshToken)},
        ${randomUUID()},
        ${new Date(Date.now() + REFRESH_TTL_MS)}
      )
    `;
    return {
      accessToken: access.token,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      admin: toAdminUser(admin),
      refreshToken,
    };
  }
}
