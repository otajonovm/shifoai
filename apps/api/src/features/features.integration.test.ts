import { config } from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ForbiddenException } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, invalidateClinicFeatureCache } from "@shifoai/db";
import { FEATURE_DISABLED_MESSAGE } from "@shifoai/schemas";
import { handleDoctorBotUpdate } from "@shifoai/ai";
import { FeaturesService } from "./features.service.js";
import { ReportsService } from "../modules/reports/reports.service.js";

config({
  path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../.env"),
});

const ownerUrl = process.env["DIRECT_URL"] ?? process.env["DATABASE_URL"];
const appUrl = process.env["DATABASE_URL"];
const suite = ownerUrl && appUrl ? describe : describe.skip;

suite("clinic feature enforcement", () => {
  const owner = createPrismaClient(ownerUrl!);
  const app = createPrismaClient(appUrl!);
  const features = new FeaturesService(app);
  const clinicId = "clinic01nur";

  beforeAll(async () => {
    invalidateClinicFeatureCache(clinicId);
    await owner.clinicFeature.deleteMany({ where: { clinicId, featureKey: "reports" } });
  });

  afterAll(async () => {
    await owner.clinicFeature.deleteMany({
      where: { clinicId, featureKey: { in: ["reports", "doctor_voice_commands", "ai_telegram"] } },
    });
    invalidateClinicFeatureCache();
    await owner.$disconnect();
    await app.$disconnect();
  });

  it("uses tariff default until an override is stored", async () => {
    const listed = await features.listForClinic(clinicId);
    const reports = listed.features.find((row) => row.key === "reports");
    expect(reports?.source).toBe("tariff");
    expect(reports?.enabled).toBe(true);

    await features.setOverride(clinicId, "reports", false, "admin-test");
    expect(await features.isEnabled(clinicId, "reports")).toBe(false);
    await expect(features.assertEnabled(clinicId, "reports")).rejects.toBeInstanceOf(ForbiddenException);
    await expect(features.assertEnabled(clinicId, "reports")).rejects.toMatchObject({
      message: FEATURE_DISABLED_MESSAGE,
    });

    await features.resetOverride(clinicId, "reports");
    expect(await features.isEnabled(clinicId, "reports")).toBe(true);
  });

  it("blocks doctor bot commands with a polite Uzbek reply when disabled", async () => {
    await features.setOverride(clinicId, "doctor_voice_commands", false, "admin-test");
    const user = await owner.user.findFirst({ where: { clinicId, role: "OWNER" } });
    expect(user).toBeTruthy();
    if (user && user.telegramUserId === null) {
      await owner.user.update({
        where: { id: user.id },
        data: { telegramUserId: 9001001n, telegramChatId: 9001001n },
      });
      user.telegramUserId = 9001001n;
      user.telegramChatId = 9001001n;
    }
    const sent: string[] = [];
    const fetchFn = (async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as { text?: string };
      if (body.text) sent.push(body.text);
      return new Response("{}", { status: 200 });
    }) as typeof fetch;

    await handleDoctorBotUpdate({
      prisma: app,
      token: "test-token",
      fetchFn,
      update: {
        update_id: Date.now(),
        message: {
          message_id: 1,
          text: "Bugungi qabullar",
          chat: { id: Number(user?.telegramChatId ?? 1) },
          from: { id: Number(user?.telegramUserId ?? 1) },
        },
      },
    });
    expect(sent.join("\n")).toContain(FEATURE_DISABLED_MESSAGE);
    await features.resetOverride(clinicId, "doctor_voice_commands");
  });

  it("records admin feature audit metadata", async () => {
    const { AdminClinicsService } = await import("../admin/admin-clinics.service.js");
    const clinics = new AdminClinicsService(app, features);
    await clinics.setFeature("admin-test", clinicId, "ai_telegram", false);
    const audit = await owner.auditLog.findFirst({
      where: { clinicId, action: "clinic.feature_override", actorType: "super_admin" },
      orderBy: { createdAt: "desc" },
    });
    expect(audit?.metadata).toMatchObject({ feature: "ai_telegram", previous: true, next: false });
    await clinics.resetFeature("admin-test", clinicId, "ai_telegram");
    void ReportsService;
  });
});
