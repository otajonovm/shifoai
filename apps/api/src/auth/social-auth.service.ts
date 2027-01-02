import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import {
  doctorBotTokenFromEnv,
  doctorBotUsernameFromEnv,
  resolveDoctorBotUsername,
} from "@shifoai/ai";
import { isFeatureEnabled, withClinic, type PrismaClient } from "@shifoai/db";
import {
  AUTH_NOT_CONNECTED_MESSAGE,
  FEATURE_DISABLED_MESSAGE,
  featureTariffDefault,
  type AuthMethodsResponse,
  type AuthProvidersResponse,
  type AuthSession,
  type ClinicPlan,
  type ClinicRole,
  type TelegramLoginWidgetRequest,
  type TelegramWebLoginStartResponse,
  type TelegramWebLoginStatusResponse,
} from "@shifoai/schemas";
import { PRISMA } from "../common/prisma.module.js";
import { AuthService } from "./auth.service.js";
import { chooseLoginCandidate } from "./choose-login.js";
import { GoogleIdTokenError, verifyGoogleIdToken, type GoogleJwks } from "./google-id-token.js";
import type { CryptoKey } from "jose";
import {
  createPkcePair,
  googleAuthorizeUrl,
  googleRedirectUri,
  randomOAuthValue,
  readGoogleOAuthConfig,
  safeWebRedirect,
  GOOGLE_TOKEN_URL,
} from "./google-oauth.js";
import { LoginLockoutService } from "./login-lockout.service.js";
import {
  googleStateKey,
  oauthClinicPendingKey,
  oauthExchangeKey,
  OauthStore,
  type GoogleOAuthStateRecord,
  type OauthClinicPendingRecord,
  type OauthExchangeRecord,
} from "./oauth-store.js";
import { canUnlinkSignInMethod } from "./sign-in-methods.js";
import {
  TelegramLoginWidgetError,
  verifyTelegramLoginWidget,
} from "./telegram-login-widget.js";

const TELEGRAM_WEB_LOGIN_TTL_MS = 5 * 60 * 1000;
const LAST_METHOD_MESSAGE = "Oxirgi kirish usulini uzib bo‘lmaydi.";

type GoogleUserRow = {
  id: string;
  clinic_id: string;
  clinic_slug: string;
  role: ClinicRole;
  is_active: boolean;
  full_name: string;
  email: string | null;
  phone_e164: string | null;
  google_sub: string | null;
  google_email: string | null;
};

type TelegramLoginRow = {
  id: string;
  status: string;
  telegram_user_id: bigint | null;
  user_id: string | null;
  clinic_id: string | null;
  expires_at: Date;
  consumed_at: Date | null;
};

function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

function httpRateLimited(): never {
  throw new HttpException("Too many login attempts", HttpStatus.TOO_MANY_REQUESTS);
}

@Injectable()
export class SocialAuthService {
  fetchFn: typeof fetch = fetch;
  googleJwks: GoogleJwks | CryptoKey | undefined;

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly auth: AuthService,
    private readonly store: OauthStore,
    private readonly lockout: LoginLockoutService,
  ) {}

  async providers(): Promise<AuthProvidersResponse> {
    const google = readGoogleOAuthConfig();
    const telegramToken = doctorBotTokenFromEnv();
    const username = telegramToken ? await this.telegramBotUsername() : null;
    return {
      google: google.configured && Boolean(googleRedirectUri()),
      telegram: Boolean(telegramToken && username),
      telegramBotUsername: username,
    };
  }

  async startGoogle(input: {
    purpose: "login" | "link";
    userId?: string;
    clinicId?: string;
    ip?: string;
  }): Promise<string> {
    await this.rateLimit(`google-start:${input.purpose}`, input.ip);
    const config = readGoogleOAuthConfig();
    const redirectUri = googleRedirectUri();
    if (!config.configured || !redirectUri) {
      throw new ServiceUnavailableException("Google kirish sozlanmagan.");
    }
    if (input.purpose === "link") {
      if (!input.userId || !input.clinicId) {
        throw new UnauthorizedException();
      }
      await this.assertFeature(input.clinicId, "login_google");
    }
    const state = randomOAuthValue();
    const nonce = randomOAuthValue();
    const pkce = createPkcePair();
    const record: GoogleOAuthStateRecord = {
      nonce,
      codeVerifier: pkce.verifier,
      purpose: input.purpose,
      userId: input.userId,
      clinicId: input.clinicId,
    };
    await this.store.set(googleStateKey(state), record);
    return googleAuthorizeUrl({
      clientId: config.clientId,
      redirectUri,
      state,
      nonce,
      challenge: pkce.challenge,
    });
  }

  async finishGoogleCallback(query: {
    code?: string;
    state?: string;
    error?: string;
  }): Promise<string> {
    if (query.error || !query.code || !query.state) {
      return safeWebRedirect("/login", { error: "oauth_failed" });
    }
    const stored = await this.store.take<GoogleOAuthStateRecord>(googleStateKey(query.state));
    if (!stored) {
      return safeWebRedirect("/login", { error: "oauth_failed" });
    }
    try {
      const identity = await this.exchangeGoogleCode(query.code, stored);
      if (stored.purpose === "link") {
        await this.linkGoogleToUser(stored, identity);
        return safeWebRedirect("/settings/security", { linked: "google" });
      }
      const resolved = await this.resolveGoogleLogin(identity);
      if (resolved.kind === "clinic_required") {
        const pending = randomOAuthValue();
        await this.store.set(oauthClinicPendingKey(pending), {
          googleSub: identity.sub,
          googleEmail: identity.email,
          userIds: resolved.userIds,
        } satisfies OauthClinicPendingRecord);
        return safeWebRedirect("/login", { clinic: "1", pending });
      }
      if (resolved.kind !== "one") {
        return safeWebRedirect("/login", { error: "not_connected" });
      }
      const code = await this.issueExchange(resolved.user, "google");
      return safeWebRedirect("/login", { oauth: code });
    } catch (error) {
      if (error instanceof ForbiddenException) {
        const message = error.message;
        if (message === FEATURE_DISABLED_MESSAGE) {
          return safeWebRedirect(stored.purpose === "link" ? "/settings/security" : "/login", {
            error: "feature_disabled",
          });
        }
        return safeWebRedirect(stored.purpose === "link" ? "/settings/security" : "/login", {
          error: "not_connected",
        });
      }
      return safeWebRedirect(stored.purpose === "link" ? "/settings/security" : "/login", {
        error: "oauth_failed",
      });
    }
  }

  async exchangeOauthCode(
    code: string,
    clinicSlug?: string,
  ): Promise<AuthSession & { refreshToken: string }> {
    const pending = await this.store.get<OauthClinicPendingRecord>(oauthClinicPendingKey(code));
    if (pending) {
      if (!clinicSlug) {
        throw new ConflictException("Clinic code required");
      }
      const identity = {
        sub: pending.googleSub,
        email: pending.googleEmail,
        emailVerified: true,
      };
      const resolved = await this.resolveGoogleLogin(identity, clinicSlug);
      if (resolved.kind !== "one") {
        await this.store.take(oauthClinicPendingKey(code));
        throw new ForbiddenException(AUTH_NOT_CONNECTED_MESSAGE);
      }
      await this.store.take(oauthClinicPendingKey(code));
      return this.completeSocialLogin(
        {
          id: resolved.user.id,
          clinicId: resolved.user.clinic_id,
          role: resolved.user.role,
          fullName: resolved.user.full_name,
          email: resolved.user.email,
          phoneE164: resolved.user.phone_e164,
        },
        "google",
      );
    }

    const record = await this.store.take<OauthExchangeRecord>(oauthExchangeKey(code));
    if (!record) {
      throw new UnauthorizedException("Kirish kodi yaroqsiz.");
    }
    const user = await withClinic(this.prisma, record.clinicId, (tx) =>
      tx.user.findUnique({ where: { id: record.userId } }),
    );
    if (!user || !user.isActive) {
      throw new ForbiddenException(AUTH_NOT_CONNECTED_MESSAGE);
    }
    return this.completeSocialLogin(user, record.amr);
  }

  async loginWithTelegramWidget(
    body: TelegramLoginWidgetRequest,
    ip?: string,
  ): Promise<AuthSession & { refreshToken: string }> {
    await this.rateLimit("telegram-widget", ip);
    const botToken = doctorBotTokenFromEnv();
    if (!botToken) {
      throw new ServiceUnavailableException("Telegram kirish sozlanmagan.");
    }
    let telegramUserId: number;
    try {
      telegramUserId = verifyTelegramLoginWidget(
        {
          id: body.id,
          first_name: body.first_name,
          last_name: body.last_name,
          username: body.username,
          photo_url: body.photo_url,
          auth_date: body.auth_date,
          hash: body.hash,
        },
        botToken,
      ).id;
    } catch (error) {
      if (error instanceof TelegramLoginWidgetError) {
        throw new UnauthorizedException("Invalid Telegram login");
      }
      throw error;
    }
    const user = await this.resolveTelegramUser(telegramUserId);
    return this.completeSocialLogin(user, "telegram_login");
  }

  async startTelegramWebLogin(ip?: string): Promise<TelegramWebLoginStartResponse> {
    await this.rateLimit("telegram-web-start", ip);
    const botToken = doctorBotTokenFromEnv();
    const username = botToken ? await this.telegramBotUsername() : null;
    if (!botToken || !username) {
      throw new ServiceUnavailableException("Telegram kirish sozlanmagan.");
    }
    const raw = randomBytes(24).toString("base64url");
    const expiresAt = new Date(Date.now() + TELEGRAM_WEB_LOGIN_TTL_MS);
    await this.prisma.$queryRaw`
      SELECT create_telegram_web_login(${hashToken(raw)}, ${expiresAt})
    `;
    return {
      token: raw,
      deepLink: `https://t.me/${username}?start=login_${raw}`,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async telegramWebLoginStatus(
    token: string,
    ip?: string,
  ): Promise<TelegramWebLoginStatusResponse & { refreshToken?: string }> {
    if (ip && (await this.lockout.isLocked(`telegram-web-status:${ip}`, ip))) {
      httpRateLimited();
    }
    const rows = await this.prisma.$queryRaw<TelegramLoginRow[]>`
      SELECT * FROM get_telegram_web_login(${hashToken(token)})
    `;
    const row = rows[0];
    if (!row || row.consumed_at || row.expires_at.getTime() <= Date.now()) {
      throw new UnauthorizedException("Kirish kodi yaroqsiz.");
    }
    if (row.status === "pending") {
      return { status: "pending" };
    }
    if (row.status === "rejected") {
      await this.prisma.$queryRaw`SELECT * FROM consume_telegram_web_login(${hashToken(token)})`;
      return { status: "rejected", message: AUTH_NOT_CONNECTED_MESSAGE };
    }
    if (row.status !== "confirmed" || !row.user_id || !row.clinic_id) {
      throw new UnauthorizedException("Kirish kodi yaroqsiz.");
    }
    const consumed = await this.prisma.$queryRaw<Array<{ status: string; user_id: string | null; clinic_id: string | null }>>`
      SELECT * FROM consume_telegram_web_login(${hashToken(token)})
    `;
    if (consumed[0]?.status !== "consumed" || !consumed[0].user_id || !consumed[0].clinic_id) {
      throw new UnauthorizedException("Kirish kodi yaroqsiz.");
    }
    const user = await withClinic(this.prisma, consumed[0].clinic_id, (tx) =>
      tx.user.findUnique({ where: { id: consumed[0]!.user_id! } }),
    );
    if (!user || !user.isActive) {
      throw new ForbiddenException(AUTH_NOT_CONNECTED_MESSAGE);
    }
    const session = await this.completeSocialLogin(user, "telegram_login");
    return {
      status: "ready",
      session: {
        accessToken: session.accessToken,
        expiresIn: session.expiresIn,
        user: session.user,
      },
      refreshToken: session.refreshToken,
    };
  }

  async methods(userId: string, clinicId: string): Promise<AuthMethodsResponse> {
    const providers = await this.providers();
    return withClinic(this.prisma, clinicId, async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user || !user.isActive) {
        throw new UnauthorizedException();
      }
      return {
        password: Boolean(user.passwordHash),
        google: {
          linked: Boolean(user.googleSub),
          available: providers.google,
        },
        telegram: {
          linked: Boolean(user.telegramUserId),
          available: providers.telegram,
          botUsername: providers.telegramBotUsername,
        },
      };
    });
  }

  async unlinkGoogle(userId: string, clinicId: string): Promise<{ ok: true }> {
    await withClinic(this.prisma, clinicId, async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user || !user.isActive) {
        throw new UnauthorizedException();
      }
      if (!user.googleSub) {
        throw new BadRequestException("Google ulanmagan.");
      }
      if (!canUnlinkSignInMethod(user, "google")) {
        throw new ForbiddenException(LAST_METHOD_MESSAGE);
      }
      await tx.user.update({
        where: { id: userId },
        data: { googleSub: null, googleEmail: null },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId: userId,
          action: "auth.google.unlink",
          entityType: "user",
          entityId: userId,
        },
      });
    });
    return { ok: true };
  }

  async unlinkTelegram(userId: string, clinicId: string): Promise<{ ok: true }> {
    await withClinic(this.prisma, clinicId, async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user || !user.isActive) {
        throw new UnauthorizedException();
      }
      if (!user.telegramUserId) {
        throw new BadRequestException("Telegram ulanmagan.");
      }
      if (!canUnlinkSignInMethod(user, "telegram")) {
        throw new ForbiddenException(LAST_METHOD_MESSAGE);
      }
      await tx.user.update({
        where: { id: userId },
        data: { telegramUserId: null, telegramChatId: null },
      });
      await tx.clinic.update({
        where: { id: clinicId },
        data: { doctorTelegramChatId: null },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId: userId,
          action: "auth.telegram.unlink",
          entityType: "user",
          entityId: userId,
        },
      });
    });
    return { ok: true };
  }

  async resolveGoogleLogin(
    identity: { sub: string; email: string; emailVerified: boolean },
    clinicSlug?: string,
  ): Promise<
    | { kind: "one"; user: GoogleUserRow }
    | { kind: "none" }
    | { kind: "clinic_required"; userIds: string[] }
  > {
    const bySub = await this.prisma.$queryRaw<GoogleUserRow[]>`
      SELECT * FROM auth_lookup_user_by_google_sub(${identity.sub})
    `;
    const linked = bySub.find((row) => row.is_active);
    if (linked) {
      await this.assertFeature(linked.clinic_id, "login_google");
      return { kind: "one", user: linked };
    }
    if (!identity.emailVerified) {
      return { kind: "none" };
    }
    const byEmail = (
      await this.prisma.$queryRaw<GoogleUserRow[]>`
        SELECT * FROM auth_lookup_users_by_email(${identity.email})
      `
    ).filter((row) => row.is_active && !row.google_sub);
    const chosen = chooseLoginCandidate(
      byEmail.map((row) => ({ ...row, clinicSlug: row.clinic_slug })),
      clinicSlug,
    );
    if (chosen.kind === "clinic_required") {
      return { kind: "clinic_required", userIds: byEmail.map((row) => row.id) };
    }
    if (chosen.kind !== "one") {
      return { kind: "none" };
    }
    await this.assertFeature(chosen.user.clinic_id, "login_google");
    await this.autoLinkGoogle(chosen.user, identity);
    return { kind: "one", user: { ...chosen.user, google_sub: identity.sub, google_email: identity.email } };
  }

  private async autoLinkGoogle(
    user: GoogleUserRow,
    identity: { sub: string; email: string },
  ): Promise<void> {
    await withClinic(this.prisma, user.clinic_id, async (tx) => {
      const current = await tx.user.findUnique({ where: { id: user.id } });
      if (!current || !current.isActive || current.googleSub) {
        throw new ForbiddenException(AUTH_NOT_CONNECTED_MESSAGE);
      }
      await tx.user.update({
        where: { id: user.id },
        data: { googleSub: identity.sub, googleEmail: identity.email },
      });
      await tx.auditLog.create({
        data: {
          clinicId: user.clinic_id,
          actorType: "doctor",
          actorId: user.id,
          action: "auth.google.auto_link",
          entityType: "user",
          entityId: user.id,
        },
      });
    });
  }

  private async linkGoogleToUser(
    state: GoogleOAuthStateRecord,
    identity: { sub: string; email: string; emailVerified: boolean },
  ): Promise<void> {
    if (!state.userId || !state.clinicId) {
      throw new UnauthorizedException();
    }
    if (!identity.emailVerified) {
      throw new ForbiddenException(AUTH_NOT_CONNECTED_MESSAGE);
    }
    await this.assertFeature(state.clinicId, "login_google");
    const existing = await this.prisma.$queryRaw<GoogleUserRow[]>`
      SELECT * FROM auth_lookup_user_by_google_sub(${identity.sub})
    `;
    if (existing[0] && existing[0].id !== state.userId) {
      throw new ForbiddenException("Bu Google akkaunt boshqa foydalanuvchiga ulangan.");
    }
    await withClinic(this.prisma, state.clinicId, async (tx) => {
      const user = await tx.user.findUnique({ where: { id: state.userId } });
      if (!user || !user.isActive) {
        throw new UnauthorizedException();
      }
      if (user.googleSub && user.googleSub !== identity.sub) {
        throw new ConflictException("Boshqa Google akkaunt allaqachon ulangan.");
      }
      await tx.user.update({
        where: { id: user.id },
        data: { googleSub: identity.sub, googleEmail: identity.email },
      });
      await tx.auditLog.create({
        data: {
          clinicId: state.clinicId!,
          actorType: "doctor",
          actorId: user.id,
          action: "auth.google.link",
          entityType: "user",
          entityId: user.id,
        },
      });
    });
  }

  private async resolveTelegramUser(telegramUserId: number) {
    const rows = await this.prisma.$queryRaw<
      Array<{ user_id: string; clinic_id: string; role: ClinicRole; telegram_chat_id: bigint | null }>
    >`SELECT * FROM resolve_doctor_by_tg_id(${BigInt(telegramUserId)})`;
    const resolved = rows[0];
    if (!resolved) {
      throw new ForbiddenException(AUTH_NOT_CONNECTED_MESSAGE);
    }
    const user = await withClinic(this.prisma, resolved.clinic_id, (tx) =>
      tx.user.findUnique({ where: { id: resolved.user_id } }),
    );
    if (!user || !user.isActive || user.telegramUserId !== BigInt(telegramUserId)) {
      throw new ForbiddenException(AUTH_NOT_CONNECTED_MESSAGE);
    }
    await this.assertFeature(user.clinicId, "login_telegram");
    return user;
  }

  private async completeSocialLogin(
    user: {
      id: string;
      clinicId: string;
      role: ClinicRole;
      fullName: string;
      email: string | null;
      phoneE164: string | null;
    },
    amr: "google" | "telegram_login",
  ): Promise<AuthSession & { refreshToken: string }> {
    const session = await this.auth.issueSession(user, amr);
    await withClinic(this.prisma, user.clinicId, async (tx) => {
      await tx.auditLog.create({
        data: {
          clinicId: user.clinicId,
          actorType: "doctor",
          actorId: user.id,
          action: amr === "google" ? "auth.login.google" : "auth.login.telegram",
          entityType: "user",
          entityId: user.id,
        },
      });
    });
    return session;
  }

  private async issueExchange(
    user: GoogleUserRow,
    amr: "google" | "telegram_login",
  ): Promise<string> {
    const code = randomOAuthValue();
    await this.store.set(oauthExchangeKey(code), {
      userId: user.id,
      clinicId: user.clinic_id,
      amr,
    } satisfies OauthExchangeRecord);
    return code;
  }

  private async exchangeGoogleCode(
    code: string,
    state: GoogleOAuthStateRecord,
  ): Promise<{ sub: string; email: string; emailVerified: boolean }> {
    const config = readGoogleOAuthConfig();
    const redirectUri = googleRedirectUri();
    if (!config.configured || !redirectUri) {
      throw new ServiceUnavailableException("Google kirish sozlanmagan.");
    }
    const body = new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
      code_verifier: state.codeVerifier,
    });
    const response = await this.fetchFn(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    if (!response.ok) {
      throw new UnauthorizedException("Google token exchange failed");
    }
    const payload = (await response.json()) as { id_token?: unknown };
    if (typeof payload.id_token !== "string") {
      throw new UnauthorizedException("Google token exchange failed");
    }
    try {
      return await verifyGoogleIdToken({
        idToken: payload.id_token,
        audience: config.clientId,
        nonce: state.nonce,
        jwks: this.googleJwks,
      });
    } catch (error) {
      if (error instanceof GoogleIdTokenError) {
        throw new UnauthorizedException("Invalid Google ID token");
      }
      throw error;
    }
  }

  private async telegramBotUsername(): Promise<string | null> {
    const fromEnv = doctorBotUsernameFromEnv();
    if (fromEnv) return fromEnv;
    const token = doctorBotTokenFromEnv();
    if (!token) return null;
    return resolveDoctorBotUsername({ token });
  }

  private async assertFeature(clinicId: string, key: "login_google" | "login_telegram"): Promise<void> {
    const enabled = await isFeatureEnabled(this.prisma, clinicId, key, (plan) =>
      featureTariffDefault(key, plan as ClinicPlan),
    );
    if (!enabled) {
      throw new ForbiddenException(FEATURE_DISABLED_MESSAGE);
    }
  }

  private async rateLimit(bucket: string, ip?: string): Promise<void> {
    try {
      await this.lockout.assertRateLimit(bucket, ip);
    } catch {
      httpRateLimited();
    }
  }
}
