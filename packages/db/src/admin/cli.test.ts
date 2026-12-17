import { config } from "dotenv";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Redis } from "ioredis";
import type { PrismaClient } from "../client.js";
import { runAdminCli } from "./cli.js";
import {
  createAdminPrisma,
  createClinic,
  linkTelegram,
  listClinics,
  setLimits,
  toggleAi,
  unlockUser,
} from "./commands.js";
import { lockoutKey } from "./lockout.js";

config({ path: resolve(process.cwd(), "../../.env") });

const hasDb = Boolean(process.env["DIRECT_URL"] ?? process.env["DATABASE_URL"]);

describe.skipIf(!hasDb)("admin CLI integration", () => {
  let prisma: PrismaClient;
  const slug = `pilot-cli-${Date.now().toString(36)}`;
  const ownerEmail = `owner-${Date.now().toString(36)}@example.test`;
  let clinicId = "";

  beforeAll(() => {
    prisma = createAdminPrisma();
  });

  afterAll(async () => {
    if (clinicId) {
      // Best-effort cleanup of pilot clinic rows (owner role).
      await prisma.auditLog.deleteMany({ where: { clinicId } }).catch(() => undefined);
      await prisma.channelConnection.deleteMany({ where: { clinicId } }).catch(() => undefined);
      await prisma.workingHours.deleteMany({ where: { clinicId } }).catch(() => undefined);
      await prisma.service.deleteMany({ where: { clinicId } }).catch(() => undefined);
      await prisma.user.deleteMany({ where: { clinicId } }).catch(() => undefined);
      await prisma.clinic.deleteMany({ where: { id: clinicId } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  });

  it("create-clinic creates clinic, owner, defaults, and audit without PII leaks", async () => {
    process.env["ADMIN_TEST_PASSWORD"] = "TestPass99!";
    const result = await createClinic(prisma, {
      slug,
      name: "Pilot Test Clinic",
      ownerEmail,
      ownerName: "Dr. Pilot",
      phone: "+998901112233",
      passwordEnv: "ADMIN_TEST_PASSWORD",
    });
    clinicId = result.clinicId;
    const joined = result.lines.join("\n");
    expect(joined).toContain(slug);
    expect(joined).toContain(ownerEmail);
    expect(joined).not.toMatch(/TestPass99/);
    expect(joined).not.toMatch(/patient|medicalNotes|message body/i);

    const clinic = await prisma.clinic.findUniqueOrThrow({ where: { slug } });
    expect(clinic.aiEnabled).toBe(true);
    expect(clinic.dailyAiRunLimit).toBe(500);
    expect(clinic.timezone).toBe("Asia/Tashkent");

    const services = await prisma.service.count({ where: { clinicId } });
    expect(services).toBe(4);
    const hours = await prisma.workingHours.count({ where: { clinicId } });
    expect(hours).toBe(7);

    const audit = await prisma.auditLog.findFirst({
      where: { clinicId, action: "clinic.create", actorType: "cli_admin" },
    });
    expect(audit).toBeTruthy();
    expect(JSON.stringify(audit?.metadata)).not.toMatch(/TestPass99/);
  });

  it("create-clinic fails when slug exists", async () => {
    await expect(
      createClinic(prisma, {
        slug,
        name: "Dup",
        ownerEmail: `other-${Date.now()}@example.test`,
      }),
    ).rejects.toThrow(/already exists/);
  });

  it("list-clinics prints operational metadata only", async () => {
    const lines = await listClinics(prisma);
    const blob = lines.join("\n");
    expect(blob).toContain("slug");
    expect(blob).toContain(slug);
    expect(blob).toContain("todayAiRuns");
    expect(blob).toContain("todayCostUsd");
    expect(blob).not.toMatch(/\+998901112233/);
    expect(blob).not.toMatch(/medicalNotes|patient full|message/i);
  });

  it("toggle-ai and set-limits write audit", async () => {
    await toggleAi(prisma, slug, false);
    const clinic = await prisma.clinic.findUniqueOrThrow({ where: { slug } });
    expect(clinic.aiEnabled).toBe(false);
    const toggleAudit = await prisma.auditLog.findFirst({
      where: { clinicId, action: "clinic.toggle_ai", actorType: "cli_admin" },
      orderBy: { createdAt: "desc" },
    });
    expect(toggleAudit).toBeTruthy();

    await setLimits(prisma, slug, 42);
    const limited = await prisma.clinic.findUniqueOrThrow({ where: { slug } });
    expect(limited.dailyAiRunLimit).toBe(42);
    const limitAudit = await prisma.auditLog.findFirst({
      where: { clinicId, action: "clinic.set_limits", actorType: "cli_admin" },
      orderBy: { createdAt: "desc" },
    });
    expect(limitAudit).toBeTruthy();
  });

  it("unlock-user clears redis lockout and audits", async () => {
    const redis = new Redis({
      host: process.env["REDIS_HOST"] ?? "127.0.0.1",
      port: Number(process.env["REDIS_PORT"] ?? "6379"),
      maxRetriesPerRequest: 1,
      lazyConnect: true,
    });
    await redis.connect();
    await redis.set(lockoutKey(ownerEmail), "5", "EX", 900);
    await redis.quit();

    const lines = await unlockUser(prisma, ownerEmail);
    expect(lines.join("\n")).toContain(ownerEmail);
    expect(lines.join("\n")).not.toMatch(/password|patient/i);

    const audit = await prisma.auditLog.findFirst({
      where: { clinicId, action: "user.unlock", actorType: "cli_admin" },
      orderBy: { createdAt: "desc" },
    });
    expect(audit).toBeTruthy();
  });

  it("link-telegram updates clinic + channel connection with audit", async () => {
    const lines = await linkTelegram(prisma, {
      slug,
      doctorChatId: "123456789",
      businessConnectionId: `biz_${slug}`,
      botUsername: "pilot_bot",
    });
    expect(lines.join("\n")).toContain(slug);

    const clinic = await prisma.clinic.findUniqueOrThrow({ where: { slug } });
    expect(clinic.doctorTelegramChatId).toBe("123456789");

    const conn = await prisma.channelConnection.findFirst({
      where: { clinicId, channel: "telegram_business" },
    });
    expect(conn?.businessConnectionId).toBe(`biz_${slug}`);
    expect(conn?.botUsername).toBe("pilot_bot");

    const audit = await prisma.auditLog.findFirst({
      where: { clinicId, action: "clinic.link_telegram", actorType: "cli_admin" },
    });
    expect(audit).toBeTruthy();
    // Metadata must not echo chat message bodies or patient names
    expect(JSON.stringify(audit?.metadata)).not.toMatch(/patient|message body/i);
  });

  it("runAdminCli returns exit 1 on duplicate slug", async () => {
    const errors: string[] = [];
    const code = await runAdminCli(
      [
        "create-clinic",
        "--slug",
        slug,
        "--name",
        "Duplicate Clinic",
        "--owner-email",
        `x-${Date.now()}@example.test`,
      ],
      { log: () => undefined, error: (line) => errors.push(line) },
    );
    expect(code).toBe(1);
    expect(errors.join("\n")).toMatch(/already exists/);
  });
});
