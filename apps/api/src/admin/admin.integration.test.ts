import { config } from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, createSuperAdmin } from "@shifoai/db";
import { JwtService } from "../auth/jwt.service.js";
import { LoginLockoutService } from "../auth/login-lockout.service.js";
import { PasswordService } from "../auth/password.service.js";
import { AdminAuthService } from "./admin-auth.service.js";
import { AdminClinicsService } from "./admin-clinics.service.js";
import { FeaturesService } from "../features/features.service.js";
import { AdminSystemService } from "./admin-system.service.js";
import { SystemEventsService } from "./system-events.service.js";
import { generateTotpCode } from "./totp.js";
import { openTotpSecret } from "../auth/totp-secret.js";
import { readAdminEncryptionKey } from "./crypto-key.js";

config({
  path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../.env"),
});

const ownerUrl = process.env["DIRECT_URL"] ?? process.env["DATABASE_URL"];
const appUrl = process.env["DATABASE_URL"];
const suite = ownerUrl && appUrl ? describe : describe.skip;

suite("super admin auth and clinic ops", () => {
  const owner = createPrismaClient(ownerUrl!);
  const app = createPrismaClient(appUrl!);
  const jwt = new JwtService();
  const passwords = new PasswordService();
  const lockout = new LoginLockoutService();
  const auth = new AdminAuthService(app, passwords, jwt, lockout);
  const clinics = new AdminClinicsService(app, new FeaturesService(app));
  const events = new SystemEventsService(app);
  const system = new AdminSystemService(app, events);
  const email = `admin-${Date.now().toString(36)}@shifoai.test`;
  const password = "AdminPass99!";
  let adminId = "";
  let clinicId = "";

  beforeAll(async () => {
    process.env["JWT_ACCESS_SECRET"] ??= "test-secret-at-least-16";
    if (!process.env["DATA_ENCRYPTION_KEY"]) {
      process.env["DATA_ENCRYPTION_KEY"] = Buffer.alloc(32, 7).toString("base64");
    }
    process.env["SUPER_ADMIN_TEST_PASSWORD"] = password;
    await createSuperAdmin(owner, {
      email,
      passwordEnv: "SUPER_ADMIN_TEST_PASSWORD",
      fullName: "Test Admin",
    });
    const row = await owner.platformAdmin.findUniqueOrThrow({ where: { email } });
    adminId = row.id;
  });

  afterAll(async () => {
    if (clinicId) {
      await owner.systemEvent.deleteMany({ where: { clinicId } }).catch(() => undefined);
      await owner.auditLog.deleteMany({ where: { clinicId } }).catch(() => undefined);
      await owner.workingHours.deleteMany({ where: { clinicId } }).catch(() => undefined);
      await owner.service.deleteMany({ where: { clinicId } }).catch(() => undefined);
      await owner.user.deleteMany({ where: { clinicId } }).catch(() => undefined);
      await owner.clinic.deleteMany({ where: { id: clinicId } }).catch(() => undefined);
    }
    await owner.platformAdmin.deleteMany({ where: { email } }).catch(() => undefined);
    await lockout.onModuleDestroy();
    await owner.$disconnect();
    await app.$disconnect();
  });

  it("enrolls TOTP, issues an admin JWT, and rejects tenant audience mixups", async () => {
    const first = await auth.loginPassword(email, password);
    expect(first.status).toBe("enroll_required");
    const enroll = await auth.startEnrollment(first.challengeToken);
    expect(enroll.secret.length).toBeGreaterThan(10);
    const stored = await owner.platformAdmin.findUniqueOrThrow({ where: { id: adminId } });
    expect(stored.totpSecretEnc).toBeTruthy();
    expect(stored.totpSecretEnc).not.toContain(enroll.secret);
    const code = generateTotpCode(openTotpSecret(stored.totpSecretEnc!, readAdminEncryptionKey()));
    const session = await auth.confirmEnrollment(first.challengeToken, code);
    const claims = await jwt.verifyAdminAccess(session.accessToken);
    expect(claims.aud).toBe("admin");
    expect(claims.amr).toBe("password_totp");
    await expect(jwt.verifyTenantAccess(session.accessToken)).rejects.toThrow();

    const tenant = await jwt.signTenantAccess({
      sub: "user01aziz",
      clinicId: "clinic01nur",
      role: "OWNER",
    });
    await expect(jwt.verifyAdminAccess(tenant.token)).rejects.toThrow();
  });

  it("locks admin login after 5 failed passwords", async () => {
    const lockedEmail = `lock-${Date.now().toString(36)}@shifoai.test`;
    process.env["SUPER_ADMIN_TEST_PASSWORD"] = password;
    await createSuperAdmin(owner, {
      email: lockedEmail,
      passwordEnv: "SUPER_ADMIN_TEST_PASSWORD",
    });
    for (let i = 0; i < 5; i += 1) {
      await expect(auth.loginPassword(lockedEmail, "wrong-password")).rejects.toThrow();
    }
    await expect(auth.loginPassword(lockedEmail, password)).rejects.toMatchObject({ status: 429 });
    await owner.platformAdmin.deleteMany({ where: { email: lockedEmail } });
  });

  it("creates a clinic, updates kill-switch/limits, and writes support audit with a reason", async () => {
    const created = await clinics.create(adminId, {
      doctorName: "Dr. Admin Test",
      clinicName: "Admin Test Clinic",
      login: `owner-${Date.now().toString(36)}@example.test`,
      plan: "start",
      dailyAiUsdLimit: 7,
    });
    clinicId = created.clinicId;
    expect(created.oneTimePassword.length).toBeGreaterThanOrEqual(8);
    expect(JSON.stringify(created)).not.toMatch(/patient|medicalNotes/i);
    await expect(
      clinics.create(adminId, {
        doctorName: "Dr. Duplicate",
        clinicName: "Duplicate Clinic",
        login: "+998901234567",
        plan: "trial",
      }),
    ).rejects.toMatchObject({ status: 409 });

    const updated = await clinics.update(adminId, clinicId, {
      aiEnabled: false,
      dailyAiRunLimit: 42,
      monthlyAiUsdLimit: 80,
    });
    expect(updated.aiEnabled).toBe(false);
    expect(updated.dailyAiRunLimit).toBe(42);

    await expect(
      clinics.support(adminId, clinicId, {
        action: "unlock_account",
        reason: "short",
        doctorConsented: true,
      }),
    ).rejects.toThrow();

    await clinics.support(adminId, clinicId, {
      action: "reset_2fa",
      reason: "Shifokor telefonini almashtirgan, shaxsi tasdiqlandi",
      doctorConsented: true,
    });
    const audit = await owner.auditLog.findFirst({
      where: { clinicId, action: "support.reset_2fa", actorType: "support" },
    });
    expect(audit).toBeTruthy();
    expect(JSON.stringify(audit?.metadata)).toContain("Shifokor telefonini");
    expect(JSON.stringify(audit?.metadata)).not.toMatch(/password|totp secret/i);
  });

  it("returns system status aggregates without patient PII", async () => {
    await events.record({
      clinicId: clinicId || "clinic01nur",
      source: "telegram_webhook",
      status: "error",
      summary: "timeout for +998901112233 patient Dilnoza",
    });
    const status = await system.status();
    const blob = JSON.stringify(status);
    expect(blob).not.toContain("+998901112233");
    expect(blob).not.toMatch(/Dilnoza|medicalNotes|message body/i);
    expect(status.telegramWebhook.successPct).toBeGreaterThanOrEqual(0);
    expect(Array.isArray(status.recentAudit)).toBe(true);
  });
});
