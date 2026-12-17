import { ConflictException } from "@nestjs/common";
import { config } from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, withClinic } from "@shifoai/db";
import { PatientsService } from "./patients.service.js";

config({
  path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../../.env"),
});

const appUrl = process.env["DATABASE_URL"];
const ownerUrl = process.env["DIRECT_URL"] ?? process.env["DATABASE_URL"];
const suite = appUrl && ownerUrl ? describe : describe.skip;

const CLINIC_A = "clinic01nur";
const CLINIC_B = "clinic02rls";
const ACTOR = "user01aziz";

suite("Patients RLS + duplicate phone", () => {
  const owner = createPrismaClient(ownerUrl!);
  const app = createPrismaClient(appUrl!);
  const service = new PatientsService(app);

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
      await tx.patientNote.deleteMany({ where: { clinicId: CLINIC_B } });
      await tx.patient.deleteMany({ where: { clinicId: CLINIC_B } });
      await tx.patient.create({
        data: {
          id: "patb01secret",
          clinicId: CLINIC_B,
          fullName: "Clinic B Secret Patient",
          phoneE164: "+998909090909",
          familyRelation: "O'zi",
        },
      });
    });
  });

  afterAll(async () => {
    await withClinic(owner, CLINIC_B, async (tx) => {
      await tx.patientNote.deleteMany({
        where: { clinicId: CLINIC_B, patient: { fullName: "Clinic B Secret Patient" } },
      });
      await tx.patient.deleteMany({
        where: { clinicId: CLINIC_B, fullName: "Clinic B Secret Patient" },
      });
    });
    await owner.$disconnect();
    await app.$disconnect();
  });

  it("blocks Clinic A from reading Clinic B patients via shifo_app", async () => {
    const leaked = await withClinic(app, CLINIC_A, async (tx) =>
      tx.patient.findMany({ where: { fullName: "Clinic B Secret Patient" } }),
    );
    expect(leaked).toEqual([]);

    const visible = await withClinic(app, CLINIC_B, async (tx) =>
      tx.patient.findMany({ where: { fullName: "Clinic B Secret Patient" } }),
    );
    expect(visible).toHaveLength(1);
  });

  it("returns DUPLICATE_PHONE then allows family duplicate", async () => {
    const phone = `+99890${String(Date.now()).slice(-7)}`;
    const first = await service.create(CLINIC_A, ACTOR, {
      fullName: "Birinchi Bemor",
      phoneE164: phone,
      allowFamilyDuplicate: false,
    });
    expect(first.phoneE164).toBe(phone);

    await expect(
      service.create(CLINIC_A, ACTOR, {
        fullName: "Ikkinchi Bemor",
        phoneE164: phone,
        allowFamilyDuplicate: false,
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    try {
      await service.create(CLINIC_A, ACTOR, {
        fullName: "Ikkinchi Bemor",
        phoneE164: phone,
        allowFamilyDuplicate: false,
      });
      expect.unreachable("expected ConflictException");
    } catch (error) {
      expect(error).toBeInstanceOf(ConflictException);
      const body = (error as ConflictException).getResponse() as {
        code?: string;
        existingPatients?: Array<{ id: string }>;
      };
      expect(body.code).toBe("DUPLICATE_PHONE");
      expect(body.existingPatients?.some((p) => p.id === first.id)).toBe(true);
    }

    const family = await service.create(CLINIC_A, ACTOR, {
      fullName: "Ikkinchi Bemor",
      phoneE164: phone,
      familyRelation: "Farzand",
      allowFamilyDuplicate: true,
    });
    expect(family.phoneE164).toBe(phone);
    expect(family.familyRelation).toBe("Farzand");

    await withClinic(owner, CLINIC_A, async (tx) => {
      await tx.patient.deleteMany({
        where: { id: { in: [first.id, family.id] } },
      });
    });
  });
});
