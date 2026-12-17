import { config } from "dotenv";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "./client.js";
import { withClinic } from "./tenant.js";

config({
  path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../.env"),
});


const appUrl = process.env["DATABASE_URL"];
const ownerUrl = process.env["DIRECT_URL"] ?? process.env["DATABASE_URL"];
const suite = appUrl && ownerUrl ? describe : describe.skip;

const CLINIC_A = "clinic01nur";
const CLINIC_B = "clinic02rls";

function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

suite("RLS isolates clinics for shifo_app", () => {
  const owner = createPrismaClient(ownerUrl!);
  const app = createPrismaClient(appUrl!);

  beforeAll(async () => {
    await withClinic(owner, CLINIC_B, async (tx) => {
      await tx.clinic.upsert({
        where: { id: CLINIC_B },
        create: {
          id: CLINIC_B,
          slug: "rls-clinic-b",
          name: "RLS Clinic B",
          doctorName: "Dr. B",
          phoneE164: "+998901111111",
          address: "Toshkent",
          slotBufferMinutes: 5,
          timezone: "Asia/Tashkent",
        },
        update: { slug: "rls-clinic-b", name: "RLS Clinic B" },
      });
      await tx.service.deleteMany({ where: { clinicId: CLINIC_B, name: "Clinic B Secret" } });
      await tx.service.create({
        data: {
          clinicId: CLINIC_B,
          name: "Clinic B Secret",
          durationMinutes: 15,
          priceUzs: 1,
          isActive: true,
          sortOrder: 99,
        },
      });
    });
  });

  afterAll(async () => {
    await withClinic(owner, CLINIC_B, async (tx) => {
      await tx.service.deleteMany({ where: { clinicId: CLINIC_B } });
      await tx.refreshToken.deleteMany({ where: { clinicId: CLINIC_B } });
      await tx.clinic.delete({ where: { id: CLINIC_B } }).catch(() => undefined);
    });
    await owner.$disconnect();
    await app.$disconnect();
  });

  it("blocks Clinic A context from reading Clinic B services", async () => {
    const leaked = await withClinic(app, CLINIC_A, async (tx) =>
      tx.service.findMany({ where: { name: "Clinic B Secret" } }),
    );
    expect(leaked).toEqual([]);

    const visible = await withClinic(app, CLINIC_B, async (tx) =>
      tx.service.findMany({ where: { name: "Clinic B Secret" } }),
    );
    expect(visible.length).toBeGreaterThan(0);
  });

  it("blocks Clinic A from reading Clinic B patients", async () => {
    await withClinic(owner, CLINIC_B, async (tx) => {
      await tx.patient.upsert({
        where: { id: "patb02rls" },
        create: {
          id: "patb02rls",
          clinicId: CLINIC_B,
          fullName: "RLS Patient B",
          phoneE164: "+998908888777",
          familyRelation: "O'zi",
        },
        update: { fullName: "RLS Patient B" },
      });
    });

    const leaked = await withClinic(app, CLINIC_A, async (tx) =>
      tx.patient.findMany({ where: { id: "patb02rls" } }),
    );
    expect(leaked).toEqual([]);

    const visible = await withClinic(app, CLINIC_B, async (tx) =>
      tx.patient.findMany({ where: { id: "patb02rls" } }),
    );
    expect(visible).toHaveLength(1);

    await withClinic(owner, CLINIC_B, async (tx) => {
      await tx.patient.deleteMany({ where: { id: "patb02rls" } });
    });
  });

  it("revokes refresh family when rotated token is reused", async () => {
    const user = await withClinic(owner, CLINIC_A, async (tx) =>
      tx.user.findFirst({ where: { clinicId: CLINIC_A } }),
    );
    expect(user).toBeTruthy();
    const familyId = randomUUID();
    const raw1 = randomBytes(32).toString("base64url");
    const id1 = randomUUID();
    const id2 = randomUUID();
    const raw2 = randomBytes(32).toString("base64url");

    await withClinic(owner, CLINIC_A, async (tx) => {
      await tx.refreshToken.create({
        data: {
          id: id1,
          userId: user!.id,
          clinicId: CLINIC_A,
          tokenHash: hashToken(raw1),
          familyId,
          expiresAt: new Date(Date.now() + 60_000),
        },
      });
    });

    await withClinic(app, CLINIC_A, async (tx) => {
      const claimed = await tx.refreshToken.updateMany({
        where: { id: id1, replacedById: null, revokedAt: null },
        data: { replacedById: id2, revokedAt: new Date() },
      });
      expect(claimed.count).toBe(1);
      await tx.refreshToken.create({
        data: {
          id: id2,
          userId: user!.id,
          clinicId: CLINIC_A,
          tokenHash: hashToken(raw2),
          familyId,
          expiresAt: new Date(Date.now() + 60_000),
        },
      });
    });

    await withClinic(app, CLINIC_A, async (tx) => {
      const claimed = await tx.refreshToken.updateMany({
        where: { id: id1, replacedById: null, revokedAt: null },
        data: { replacedById: randomUUID(), revokedAt: new Date() },
      });
      expect(claimed.count).toBe(0);
      await tx.refreshToken.updateMany({
        where: { familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });

    const active = await withClinic(app, CLINIC_A, async (tx) =>
      tx.refreshToken.count({ where: { familyId, revokedAt: null } }),
    );
    expect(active).toBe(0);
  });

  it("isolates ai_runs and notification_deliveries by clinic", async () => {
    const runId = `airun_rls_${randomUUID().slice(0, 8)}`;
    const deliveryId = `ndel_rls_${randomUUID().slice(0, 8)}`;

    await withClinic(owner, CLINIC_B, async (tx) => {
      await tx.aiRun.create({
        data: {
          id: runId,
          clinicId: CLINIC_B,
          kind: "conversation_turn",
          provider: "mock",
          model: "mock",
          promptTokens: 1,
          completionTokens: 1,
          totalTokens: 2,
          estimatedCostUsd: 0,
          latencyMs: 1,
          status: "success",
        },
      });
      await tx.notificationDelivery.create({
        data: {
          id: deliveryId,
          clinicId: CLINIC_B,
          eventType: "handoff_requested",
          channel: "DOCTOR_TELEGRAM",
          payloadSummary: "RLS secret",
          status: "queued",
        },
      });
    });

    const leakedRuns = await withClinic(app, CLINIC_A, async (tx) =>
      tx.aiRun.findMany({ where: { id: runId } }),
    );
    const leakedDeliveries = await withClinic(app, CLINIC_A, async (tx) =>
      tx.notificationDelivery.findMany({ where: { id: deliveryId } }),
    );
    expect(leakedRuns).toEqual([]);
    expect(leakedDeliveries).toEqual([]);

    const visibleRuns = await withClinic(app, CLINIC_B, async (tx) =>
      tx.aiRun.findMany({ where: { id: runId } }),
    );
    const visibleDeliveries = await withClinic(app, CLINIC_B, async (tx) =>
      tx.notificationDelivery.findMany({ where: { id: deliveryId } }),
    );
    expect(visibleRuns).toHaveLength(1);
    expect(visibleDeliveries).toHaveLength(1);

    await withClinic(owner, CLINIC_B, async (tx) => {
      await tx.notificationDelivery.deleteMany({ where: { id: deliveryId } });
      await tx.aiRun.deleteMany({ where: { id: runId } });
    });
  });
});
