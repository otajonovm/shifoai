import { config } from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, createHmac } from "node:crypto";
import { ForbiddenException } from "@nestjs/common";
import { SignJWT, generateKeyPair } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, invalidateClinicFeatureCache } from "@shifoai/db";
import { AUTH_NOT_CONNECTED_MESSAGE } from "@shifoai/schemas";
import { AuthService } from "./auth.service.js";
import { JwtService } from "./jwt.service.js";
import { LoginLockoutService } from "./login-lockout.service.js";
import { googleStateKey, OauthStore } from "./oauth-store.js";
import { PasswordService } from "./password.service.js";
import { SocialAuthService } from "./social-auth.service.js";
import { telegramLoginDataCheckString } from "./telegram-login-widget.js";
import { FeaturesService } from "../features/features.service.js";

config({
  path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../.env"),
});

const ownerUrl = process.env["DIRECT_URL"] ?? process.env["DATABASE_URL"];
const appUrl = process.env["DATABASE_URL"];
const suite = ownerUrl && appUrl ? describe : describe.skip;

suite("google and telegram web sign-in", () => {
  const owner = createPrismaClient(ownerUrl!);
  const app = createPrismaClient(appUrl!);
  const jwt = new JwtService();
  const passwords = new PasswordService();
  const lockout = new LoginLockoutService();
  const store = new OauthStore();
  const auth = new AuthService(app, passwords, jwt, lockout);
  const social = new SocialAuthService(app, auth, store, lockout);
  const features = new FeaturesService(app);
  const stamp = Date.now().toString(36);
  const email = `oauth-${stamp}@shifoai.test`;
  const unknownEmail = `missing-${stamp}@shifoai.test`;
  let clinicId = "";
  let userId = "";
  const telegramUserId = 8_001_000_000 + Math.floor(Math.random() * 100000);

  beforeAll(async () => {
    process.env["JWT_ACCESS_SECRET"] ??= "test-secret-at-least-16";
    process.env["GOOGLE_OAUTH_CLIENT_ID"] = "google-client";
    process.env["GOOGLE_OAUTH_CLIENT_SECRET"] = "google-secret";
    process.env["PUBLIC_API_URL"] = "http://localhost:4000";
    process.env["WEB_APP_URL"] = "http://localhost:3000";
    process.env["DOCTOR_BOT_TOKEN"] = "123456:TEST_DOCTOR_BOT";
    process.env["DOCTOR_BOT_USERNAME"] = "shifoaidoktorbot";
    const passwordHash = await passwords.hash("Demo1234!");
    const clinic = await owner.clinic.create({
      data: {
        name: "OAuth Clinic",
        slug: `oauth-${stamp}`,
        doctorName: "OAuth Doctor",
      },
    });
    clinicId = clinic.id;
    const user = await owner.user.create({
      data: {
        clinicId,
        fullName: "OAuth Doctor",
        email,
        passwordHash,
        telegramUserId: BigInt(telegramUserId),
        telegramChatId: BigInt(telegramUserId),
      },
    });
    userId = user.id;
  });

  afterAll(async () => {
    if (clinicId) {
      await owner.clinicFeature.deleteMany({ where: { clinicId } }).catch(() => undefined);
      await owner.auditLog.deleteMany({ where: { clinicId } }).catch(() => undefined);
      await owner.refreshToken.deleteMany({ where: { clinicId } }).catch(() => undefined);
      await owner.user.deleteMany({ where: { clinicId } }).catch(() => undefined);
      await owner.clinic.deleteMany({ where: { id: clinicId } }).catch(() => undefined);
    }
    invalidateClinicFeatureCache();
    await store.onModuleDestroy();
    await lockout.onModuleDestroy();
    await owner.$disconnect();
    await app.$disconnect();
  });

  it("signs in when google_sub already matches and writes no new user", async () => {
    await owner.user.update({
      where: { id: userId },
      data: { googleSub: `sub-${stamp}`, googleEmail: email },
    });
    const before = await owner.user.count();
    const resolved = await social.resolveGoogleLogin({
      sub: `sub-${stamp}`,
      email,
      emailVerified: true,
    });
    expect(resolved.kind).toBe("one");
    expect(await owner.user.count()).toBe(before);
  });

  it("auto-links on exact verified email match and writes an audit row", async () => {
    await owner.user.update({
      where: { id: userId },
      data: { googleSub: null, googleEmail: null },
    });
    const resolved = await social.resolveGoogleLogin({
      sub: `auto-${stamp}`,
      email,
      emailVerified: true,
    });
    expect(resolved.kind).toBe("one");
    const stored = await owner.user.findUniqueOrThrow({ where: { id: userId } });
    expect(stored.googleSub).toBe(`auto-${stamp}`);
    const audit = await owner.auditLog.findFirst({
      where: { clinicId, action: "auth.google.auto_link" },
    });
    expect(audit).toBeTruthy();
    expect(JSON.stringify(audit)).not.toContain(email);
  });

  it("does not auto-link an unverified email or create a user for an unknown identity", async () => {
    await owner.user.update({
      where: { id: userId },
      data: { googleSub: null, googleEmail: null },
    });
    const unverified = await social.resolveGoogleLogin({
      sub: `unverified-${stamp}`,
      email,
      emailVerified: false,
    });
    expect(unverified.kind).toBe("none");
    const before = await owner.user.count();
    const unknown = await social.resolveGoogleLogin({
      sub: `unknown-${stamp}`,
      email: unknownEmail,
      emailVerified: true,
    });
    expect(unknown.kind).toBe("none");
    expect(await owner.user.count()).toBe(before);
    const stored = await owner.user.findUniqueOrThrow({ where: { id: userId } });
    expect(stored.googleSub).toBeNull();
  });

  it("rejects a Google callback with the wrong audience and creates nothing", async () => {
    const { privateKey, publicKey } = await generateKeyPair("RS256");
    social.googleJwks = publicKey;
    social.fetchFn = (async () =>
      new Response(
        JSON.stringify({
          id_token: await new SignJWT({
            nonce: "nonce-wrong-aud",
            email,
            email_verified: true,
          })
            .setProtectedHeader({ alg: "RS256" })
            .setIssuer("https://accounts.google.com")
            .setAudience("other-client")
            .setSubject(`wrong-aud-${stamp}`)
            .setIssuedAt()
            .setExpirationTime("10m")
            .sign(privateKey),
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      )) as typeof fetch;
    await store.set(googleStateKey("state-wrong-aud"), {
      nonce: "nonce-wrong-aud",
      codeVerifier: "verifier",
      purpose: "login",
    });
    const before = await owner.user.count();
    const redirect = await social.finishGoogleCallback({ code: "code", state: "state-wrong-aud" });
    expect(redirect).toContain("error=oauth_failed");
    expect(await owner.user.count()).toBe(before);
  });

  it("completes a valid Google callback for a linked user", async () => {
    await owner.user.update({
      where: { id: userId },
      data: { googleSub: `cb-${stamp}`, googleEmail: email },
    });
    const { privateKey, publicKey } = await generateKeyPair("RS256");
    social.googleJwks = publicKey;
    social.fetchFn = (async () =>
      new Response(
        JSON.stringify({
          id_token: await new SignJWT({
            nonce: "nonce-ok",
            email,
            email_verified: true,
          })
            .setProtectedHeader({ alg: "RS256" })
            .setIssuer("https://accounts.google.com")
            .setAudience("google-client")
            .setSubject(`cb-${stamp}`)
            .setIssuedAt()
            .setExpirationTime("10m")
            .sign(privateKey),
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      )) as typeof fetch;
    await store.set(googleStateKey("state-ok"), {
      nonce: "nonce-ok",
      codeVerifier: "verifier",
      purpose: "login",
    });
    const redirect = await social.finishGoogleCallback({ code: "code", state: "state-ok" });
    expect(redirect).toContain("oauth=");
    const code = new URL(redirect).searchParams.get("oauth");
    expect(code).toBeTruthy();
    const session = await social.exchangeOauthCode(code!);
    expect(session.user.id).toBe(userId);
    const claims = await jwt.verifyTenantAccess(session.accessToken);
    expect(claims.amr).toBe("google");
  });

  it("accepts a valid Telegram widget login and rejects unknown ids without creating users", async () => {
    const authDate = Math.floor(Date.now() / 1000);
    const payload = {
      id: telegramUserId,
      first_name: "OAuth",
      auth_date: authDate,
    };
    const hash = createHmac("sha256", createHash("sha256").update("123456:TEST_DOCTOR_BOT").digest())
      .update(telegramLoginDataCheckString({ ...payload, hash: "00".repeat(32) }))
      .digest("hex");
    const session = await social.loginWithTelegramWidget({ ...payload, hash });
    expect(session.user.id).toBe(userId);
    const claims = await jwt.verifyTenantAccess(session.accessToken);
    expect(claims.amr).toBe("telegram_login");

    const unknown = {
      id: telegramUserId + 99,
      auth_date: authDate,
    };
    const unknownHash = createHmac(
      "sha256",
      createHash("sha256").update("123456:TEST_DOCTOR_BOT").digest(),
    )
      .update(telegramLoginDataCheckString({ ...unknown, hash: "00".repeat(32) }))
      .digest("hex");
    const before = await owner.user.count();
    await expect(
      social.loginWithTelegramWidget({ ...unknown, hash: unknownHash }),
    ).rejects.toMatchObject({ message: AUTH_NOT_CONNECTED_MESSAGE });
    expect(await owner.user.count()).toBe(before);
  });

  it("links and unlinks Google from settings and keeps the password method", async () => {
    await owner.user.update({
      where: { id: userId },
      data: { googleSub: `settings-${stamp}`, googleEmail: email },
    });
    const methods = await social.methods(userId, clinicId);
    expect(methods.google.linked).toBe(true);
    expect(methods.password).toBe(true);
    await social.unlinkGoogle(userId, clinicId);
    const stored = await owner.user.findUniqueOrThrow({ where: { id: userId } });
    expect(stored.googleSub).toBeNull();
    const audit = await owner.auditLog.findFirst({
      where: { clinicId, action: "auth.google.unlink" },
    });
    expect(audit).toBeTruthy();
  });

  it("blocks unlinking the last remaining sign-in method", async () => {
    await owner.user.update({
      where: { id: userId },
      data: { passwordHash: "", googleSub: `last-${stamp}`, telegramUserId: null, telegramChatId: null },
    });
    await expect(social.unlinkGoogle(userId, clinicId)).rejects.toBeInstanceOf(ForbiddenException);
    const passwordHash = await passwords.hash("Demo1234!");
    await owner.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        telegramUserId: BigInt(telegramUserId),
        telegramChatId: BigInt(telegramUserId),
      },
    });
  });

  it("enforces the login_google feature flag", async () => {
    await features.setOverride(clinicId, "login_google", false, "test");
    await owner.user.update({
      where: { id: userId },
      data: { googleSub: `flag-${stamp}` },
    });
    await expect(
      social.resolveGoogleLogin({
        sub: `flag-${stamp}`,
        email,
        emailVerified: true,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await features.resetOverride(clinicId, "login_google");
  });
});
