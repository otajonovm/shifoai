import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { PrismaClient } from "@shifoai/db";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_COOKIE_POLICY,
  type AuthSession,
  type AuthUser,
} from "@shifoai/schemas";
import { PRISMA } from "../common/prisma.module.js";
import { decideRefresh } from "./refresh-token.js";
import { JwtService } from "./jwt.service.js";
import { LoginLockoutService } from "./login-lockout.service.js";
import { PasswordService } from "./password.service.js";

const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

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

  async login(identifier: string, password: string): Promise<AuthSession & { refreshToken: string }> {
    if (await this.lockout.isLocked(identifier)) {
      throw new HttpException("Too many login attempts", HttpStatus.TOO_MANY_REQUESTS);
    }

    const normalized = identifier.trim().toLowerCase();
    const phoneCandidate = identifier.trim();
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          { email: normalized },
          { phoneE164: phoneCandidate },
        ],
      },
    });

    const valid =
      user !== null && (await this.passwords.verify(password, user.passwordHash));
    if (!valid || !user) {
      await this.lockout.registerFailure(identifier);
      throw new UnauthorizedException("Invalid credentials");
    }

    await this.lockout.clear(identifier);
    return this.issueSession(user);
  }

  async refresh(rawRefreshToken: string | undefined): Promise<AuthSession & { refreshToken: string }> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException();
    }
    const tokenHash = hashToken(rawRefreshToken);
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
    });
    if (!existing) {
      throw new UnauthorizedException();
    }

    const decision = decideRefresh(existing, new Date());
    if (decision === "reuse") {
      await this.prisma.refreshToken.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException();
    }
    if (decision === "expired") {
      throw new UnauthorizedException();
    }

    const user = await this.prisma.user.findUnique({ where: { id: existing.userId } });
    if (!user) {
      throw new UnauthorizedException();
    }

    const nextRaw = randomBytes(32).toString("base64url");
    const nextHash = hashToken(nextRaw);
    const nextId = randomUUID();
    await this.prisma.$transaction([
      this.prisma.refreshToken.create({
        data: {
          id: nextId,
          userId: user.id,
          clinicId: user.clinicId,
          tokenHash: nextHash,
          familyId: existing.familyId,
          expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
        },
      }),
      this.prisma.refreshToken.update({
        where: { id: existing.id },
        data: { replacedById: nextId, revokedAt: new Date() },
      }),
    ]);

    const access = await this.jwt.signTenantAccess({
      sub: user.id,
      clinicId: user.clinicId,
      role: user.role,
    });
    return {
      accessToken: access.token,
      expiresIn: access.expiresIn,
      user: toAuthUser(user),
      refreshToken: nextRaw,
    };
  }

  async logout(rawRefreshToken: string | undefined): Promise<{ ok: true }> {
    if (!rawRefreshToken) {
      return { ok: true };
    }
    const tokenHash = hashToken(rawRefreshToken);
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
    });
    if (existing) {
      await this.prisma.refreshToken.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return { ok: true };
  }

  async me(userId: string): Promise<{ user: AuthUser }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException();
    }
    return { user: toAuthUser(user) };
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
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        clinicId: user.clinicId,
        tokenHash: hashToken(refreshToken),
        familyId: randomUUID(),
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      },
    });
    return {
      accessToken: access.token,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      user: toAuthUser(user),
      refreshToken,
    };
  }
}
