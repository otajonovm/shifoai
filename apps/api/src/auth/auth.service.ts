import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { doctorBotTokenFromEnv } from "@shifoai/ai";
import { withClinic, type PrismaClient } from "@shifoai/db";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_COOKIE_POLICY,
  type AuthSession,
  type AuthUser,
  type ClinicRole,
} from "@shifoai/schemas";
import { PRISMA } from "../common/prisma.module.js";
import { decideRefresh } from "./refresh-token.js";
import { JwtService } from "./jwt.service.js";
import { LoginLockoutService } from "./login-lockout.service.js";
import { PasswordService } from "./password.service.js";
import {
  assertTelegramUserLink,
  TelegramInitDataError,
  verifyTelegramInitData,
} from "./telegram-init-data.js";

const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

type LoginUserRow = {
  id: string;
  clinic_id: string;
  password_hash: string;
  role: ClinicRole;
  is_active: boolean;
  full_name: string;
  email: string | null;
  phone_e164: string | null;
};

type RefreshTokenRow = {
  id: string;
  user_id: string;
  clinic_id: string;
  family_id: string;
  replaced_by_id: string | null;
  revoked_at: Date | null;
  expires_at: Date;
};

type TelegramUserLookupRow = {
  user_id: string;
  clinic_id: string;
  is_active: boolean;
};

function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

function toAuthUser(user: {
  id: string;
  clinicId: string;
  role: AuthUser["role"];
  fullName: string;
  email: string | null;
  phoneE164: string | null;
}): AuthUser {
  return {
    id: user.id,
    clinicId: user.clinicId,
    role: user.role,
    fullName: user.fullName,
    email: user.email,
    phoneE164: user.phoneE164,
  };
}

@Injectable()
export class AuthService {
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
    const secure = process.env["NODE_ENV"] === "production";
    return {
      name: REFRESH_COOKIE_POLICY.name,
      httpOnly: REFRESH_COOKIE_POLICY.httpOnly,
      secure,
      sameSite: REFRESH_COOKIE_POLICY.sameSite,
      path: REFRESH_COOKIE_POLICY.path,
      maxAge: REFRESH_TTL_MS,
    };
  }

  private async lookupLoginUser(identifier: string): Promise<LoginUserRow | null> {
    const rows = await this.prisma.$queryRaw<LoginUserRow[]>`
      SELECT * FROM auth_lookup_user_for_login(${identifier})
    `;
    return rows[0] ?? null;
  }

  async login(
    identifier: string,
    password: string,
    ip?: string,
  ): Promise<AuthSession & { refreshToken: string }> {
    if (await this.lockout.isLocked(identifier, ip)) {
      throw new HttpException("Too many login attempts", HttpStatus.TOO_MANY_REQUESTS);
    }

    const normalized = identifier.trim().toLowerCase();
    const phoneCandidate = identifier.trim();
    const user =
      (await this.lookupLoginUser(normalized)) ??
      (normalized === phoneCandidate ? null : await this.lookupLoginUser(phoneCandidate));

    const valid =
      user !== null &&
      user.is_active &&
      (await this.passwords.verify(password, user.password_hash));
    if (!valid || !user) {
      await this.lockout.registerFailure(identifier, ip);
      throw new UnauthorizedException("Invalid credentials");
    }

    await this.lockout.clear(identifier);
    const session = await this.issueSession({
      id: user.id,
      clinicId: user.clinic_id,
      role: user.role,
      fullName: user.full_name,
      email: user.email,
      phoneE164: user.phone_e164,
    });
    await withClinic(this.prisma, user.clinic_id, async (tx) => {
      await tx.auditLog.create({
        data: {
          clinicId: user.clinic_id,
          actorType: "doctor",
          actorId: user.id,
          action: "auth.login",
          entityType: "user",
          entityId: user.id,
        },
      });
    });
    return session;
  }

  async refresh(rawRefreshToken: string | undefined): Promise<AuthSession & { refreshToken: string }> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException();
    }
    const tokenHash = hashToken(rawRefreshToken);
    const found = await this.prisma.$queryRaw<RefreshTokenRow[]>`
      SELECT * FROM auth_lookup_refresh_token(${tokenHash})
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
      await withClinic(this.prisma, existing.clinic_id, async (tx) => {
        await tx.refreshToken.updateMany({
          where: { familyId: existing.family_id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      });
      throw new UnauthorizedException();
    }
    if (decision === "expired") {
      throw new UnauthorizedException();
    }

    const nextRaw = randomBytes(32).toString("base64url");
    const nextHash = hashToken(nextRaw);
    const nextId = randomUUID();

    const rotated = await withClinic(this.prisma, existing.clinic_id, async (tx) => {
      const claimed = await tx.refreshToken.updateMany({
        where: {
          id: existing.id,
          replacedById: null,
          revokedAt: null,
        },
        data: {
          replacedById: nextId,
          revokedAt: new Date(),
        },
      });
      if (claimed.count === 0) {
        await tx.refreshToken.updateMany({
          where: { familyId: existing.family_id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        return null;
      }

      await tx.refreshToken.create({
        data: {
          id: nextId,
          userId: existing.user_id,
          clinicId: existing.clinic_id,
          tokenHash: nextHash,
          familyId: existing.family_id,
          expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
        },
      });

      const user = await tx.user.findUnique({ where: { id: existing.user_id } });
      if (!user || !user.isActive) {
        return null;
      }
      return user;
    });

    if (!rotated) {
      throw new UnauthorizedException();
    }

    const access = await this.jwt.signTenantAccess({
      sub: rotated.id,
      clinicId: rotated.clinicId,
      role: rotated.role,
    });
    return {
      accessToken: access.token,
      expiresIn: access.expiresIn,
      user: toAuthUser(rotated),
      refreshToken: nextRaw,
    };
  }

  async logout(rawRefreshToken: string | undefined): Promise<{ ok: true }> {
    if (!rawRefreshToken) {
      return { ok: true };
    }
    const tokenHash = hashToken(rawRefreshToken);
    const found = await this.prisma.$queryRaw<RefreshTokenRow[]>`
      SELECT * FROM auth_lookup_refresh_token(${tokenHash})
    `;
    const existing = found[0];
    if (!existing) {
      return { ok: true };
    }
    await withClinic(this.prisma, existing.clinic_id, async (tx) => {
      await tx.refreshToken.updateMany({
        where: { familyId: existing.family_id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          clinicId: existing.clinic_id,
          actorType: "doctor",
          actorId: existing.user_id,
          action: "auth.logout",
          entityType: "user",
          entityId: existing.user_id,
        },
      });
    });
    return { ok: true };
  }

  async loginTelegramMiniApp(initData: string): Promise<AuthSession> {
    const botToken = doctorBotTokenFromEnv();
    if (!botToken) {
      throw new HttpException(
        "Telegram Mini App hozir sozlanmagan. Administrator DOCTOR_BOT_TOKEN ni qo'shishi kerak.",
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    let telegramUserId: number;
    try {
      telegramUserId = verifyTelegramInitData(initData, botToken).id;
    } catch (error) {
      if (error instanceof TelegramInitDataError) {
        throw new HttpException(
          "Telegram sessiyasi yaroqsiz yoki muddati o'tgan. Mini ilovani qayta oching.",
          error.statusCode,
        );
      }
      throw error;
    }

    const found = await this.prisma.$queryRaw<TelegramUserLookupRow[]>`
      SELECT * FROM doctor_bot_lookup_telegram_user(${String(telegramUserId)})
    `;
    const linked = found[0];
    if (!linked || !linked.is_active) {
      throw new HttpException(
        "Telegram hisobingiz hali ulanmagan. ShifoAI Sozlamalaridan Shifokor botini ulang.",
        HttpStatus.FORBIDDEN,
      );
    }

    let user;
    try {
      user = await withClinic(this.prisma, linked.clinic_id, async (tx) => {
        const row = await tx.user.findUnique({ where: { id: linked.user_id } });
        if (!row || !row.isActive) {
          return null;
        }
        assertTelegramUserLink(telegramUserId, row.telegramUserId);
        await tx.auditLog.create({
          data: {
            clinicId: linked.clinic_id,
            actorType: "doctor",
            actorId: row.id,
            action: "auth.telegram_mini_app",
            entityType: "user",
            entityId: row.id,
          },
        });
        return row;
      });
    } catch (error) {
      if (error instanceof TelegramInitDataError) {
        throw new HttpException(
          "Telegram hisobingiz hali ulanmagan. ShifoAI Sozlamalaridan Shifokor botini ulang.",
          error.statusCode,
        );
      }
      throw error;
    }
    if (!user) {
      throw new HttpException(
        "Telegram hisobingiz hali ulanmagan. ShifoAI Sozlamalaridan Shifokor botini ulang.",
        HttpStatus.FORBIDDEN,
      );
    }

    const access = await this.jwt.signTenantAccess({
      sub: user.id,
      clinicId: user.clinicId,
      role: user.role,
      amr: "tg",
    });
    return {
      accessToken: access.token,
      expiresIn: access.expiresIn,
      user: toAuthUser(user),
    };
  }

  async me(userId: string, clinicId: string): Promise<{ user: AuthUser }> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user || !user.isActive) {
        throw new UnauthorizedException();
      }
      return { user: toAuthUser(user) };
    });
  }

  private async issueSession(user: {
    id: string;
    clinicId: string;
    role: AuthUser["role"];
    fullName: string;
    email: string | null;
    phoneE164: string | null;
  }): Promise<AuthSession & { refreshToken: string }> {
    const access = await this.jwt.signTenantAccess({
      sub: user.id,
      clinicId: user.clinicId,
      role: user.role,
    });
    const refreshToken = randomBytes(32).toString("base64url");
    await withClinic(this.prisma, user.clinicId, async (tx) => {
      await tx.refreshToken.create({
        data: {
          userId: user.id,
          clinicId: user.clinicId,
          tokenHash: hashToken(refreshToken),
          familyId: randomUUID(),
          expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
        },
      });
    });
    return {
      accessToken: access.token,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      user: toAuthUser(user),
      refreshToken,
    };
  }
}
