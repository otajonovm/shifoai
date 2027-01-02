import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  BadRequestException,
  UnauthorizedException,
} from "@nestjs/common";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { doctorBotTokenFromEnv } from "@shifoai/ai";
import { isFeatureEnabled, withClinic, type PrismaClient } from "@shifoai/db";
import { featureTariffDefault, type ClinicPlan } from "@shifoai/schemas";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_COOKIE_POLICY,
  type AuthSession,
  type AuthUser,
  type ClinicRole,
} from "@shifoai/schemas";
import { PRISMA } from "../common/prisma.module.js";
import { chooseLoginCandidate } from "./choose-login.js";
import { decideRefresh } from "./refresh-token.js";
import { JwtService } from "./jwt.service.js";
import { LoginLockoutService } from "./login-lockout.service.js";
import { PasswordService } from "./password.service.js";
import { TelegramInitDataError, verifyTelegramInitData } from "./telegram-init-data.js";

const TELEGRAM_UNLINKED_MESSAGE =
  "Telegram akkauntingiz ulanmagan. Avval veb-paneldan Shifokor botini ulang.";

const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

type LoginUserRow = {
  id: string;
  clinic_id: string;
  clinic_slug: string;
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

  private async lookupLoginUsers(identifier: string): Promise<LoginUserRow[]> {
    return this.prisma.$queryRaw<LoginUserRow[]>`
      SELECT * FROM auth_lookup_user_for_login(${identifier})
    `;
  }

  async login(
    identifier: string,
    password: string,
    ip?: string,
    clinicSlug?: string,
  ): Promise<AuthSession & { refreshToken: string }> {
    if (await this.lockout.isLocked(identifier, ip)) {
      throw new HttpException("Too many login attempts", HttpStatus.TOO_MANY_REQUESTS);
    }

    const normalized = identifier.trim().toLowerCase();
    const phoneCandidate = identifier.trim();
    const found = [
      ...(await this.lookupLoginUsers(normalized)),
      ...(normalized === phoneCandidate ? [] : await this.lookupLoginUsers(phoneCandidate)),
    ];
    const candidates = [...new Map(found.map((row) => [row.id, row])).values()].filter(
      (row) => row.is_active,
    );
    const verified: Array<LoginUserRow & { clinicSlug: string }> = [];
    for (const row of candidates) {
      if (await this.passwords.verify(password, row.password_hash)) {
        verified.push({ ...row, clinicSlug: row.clinic_slug });
      }
    }
    const chosen = chooseLoginCandidate(verified, clinicSlug);
    if (chosen.kind === "clinic_required") {
      throw new ConflictException("Clinic code required");
    }
    if (chosen.kind !== "one") {
      await this.lockout.registerFailure(identifier, ip);
      throw new UnauthorizedException("Invalid credentials");
    }
    const user = chosen.user;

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

  async loginWithTelegramWebApp(initData: string): Promise<AuthSession> {
    const botToken = doctorBotTokenFromEnv();
    if (!botToken) {
      throw new UnauthorizedException("Doctor bot is not configured");
    }

    let telegramUserId: number;
    try {
      telegramUserId = verifyTelegramInitData(initData, botToken).id;
    } catch (error) {
      if (error instanceof TelegramInitDataError) {
        throw new UnauthorizedException("Invalid Telegram initData");
      }
      throw error;
    }

    const rows = await this.prisma.$queryRaw<
      Array<{
        user_id: string;
        clinic_id: string;
        role: ClinicRole;
        telegram_chat_id: bigint | null;
      }>
    >`SELECT * FROM resolve_doctor_by_tg_id(${BigInt(telegramUserId)})`;
    const resolved = rows[0];
    if (!resolved) {
      throw new ForbiddenException(TELEGRAM_UNLINKED_MESSAGE);
    }

    const user = await withClinic(this.prisma, resolved.clinic_id, (tx) =>
      tx.user.findUnique({ where: { id: resolved.user_id } }),
    );
    if (!user || !user.isActive) {
      throw new ForbiddenException(TELEGRAM_UNLINKED_MESSAGE);
    }
    if (user.telegramUserId === null || user.telegramUserId !== BigInt(telegramUserId)) {
      throw new ForbiddenException(TELEGRAM_UNLINKED_MESSAGE);
    }
    const miniApp = await isFeatureEnabled(this.prisma, user.clinicId, "mini_app", (plan) =>
      featureTariffDefault("mini_app", plan as ClinicPlan),
    );
    if (!miniApp) {
      throw new ForbiddenException("Bu funksiya ushbu kabinet uchun o‘chirilgan.");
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

  async changePassword(
    userId: string,
    clinicId: string,
    currentPassword: string,
    newPassword: string,
    currentRefreshToken?: string,
  ): Promise<{ ok: true }> {
    if (newPassword.length < 8) {
      throw new BadRequestException("Yangi parol kamida 8 ta belgidan iborat bo'lishi kerak.");
    }
    if (currentPassword === newPassword) {
      throw new BadRequestException("Yangi parol joriy paroldan farq qilishi kerak.");
    }

    const currentFamilyId = currentRefreshToken
      ? (
          await this.prisma.$queryRaw<RefreshTokenRow[]>`
            SELECT * FROM auth_lookup_refresh_token(${hashToken(currentRefreshToken)})
          `
        )[0]?.family_id
      : undefined;

    await withClinic(this.prisma, clinicId, async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user || !user.isActive) {
        throw new UnauthorizedException();
      }
      const matches = await this.passwords.verify(currentPassword, user.passwordHash);
      if (!matches) {
        throw new UnauthorizedException("Joriy parol noto'g'ri.");
      }
      const passwordHash = await this.passwords.hash(newPassword);
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash },
      });
      await tx.refreshToken.updateMany({
        where: {
          userId,
          revokedAt: null,
          ...(currentFamilyId ? { familyId: { not: currentFamilyId } } : {}),
        },
        data: { revokedAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId: userId,
          action: "auth.password_change",
          entityType: "user",
          entityId: userId,
        },
      });
    });
    return { ok: true };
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

  async issueSession(
    user: {
      id: string;
      clinicId: string;
      role: AuthUser["role"];
      fullName: string;
      email: string | null;
      phoneE164: string | null;
    },
    amr: "password" | "tg" | "google" | "telegram_login" = "password",
  ): Promise<AuthSession & { refreshToken: string }> {
    const access = await this.jwt.signTenantAccess({
      sub: user.id,
      clinicId: user.clinicId,
      role: user.role,
      amr,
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
