import { ConflictException } from "@nestjs/common";
import { config } from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, withClinic } from "@shifoai/db";
import { AppointmentsService } from "./appointments.service.js";
import { tashkentDateTime, tashkentYmd } from "./slots.js";

config({
  path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../../.env"),
});

const appUrl = process.env["DATABASE_URL"];
const ownerUrl = process.env["DIRECT_URL"] ?? process.env["DATABASE_URL"];
const suite = appUrl && ownerUrl ? describe : describe.skip;

const CLINIC_A = "clinic01nur";
const CLINIC_B = "clinic02rls";
const ACTOR = "user01aziz";

suite("Appointments RLS + SLOT_CONFLICT", () => {
  const owner = createPrismaClient(ownerUrl!);
  const app = createPrismaClient(appUrl!);
  const service = new AppointmentsService(app);
  let serviceId = "";
  let patientId = "";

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
      await tx.appointment.deleteMany({ where: { clinicId: CLINIC_B } });
      await tx.patient.deleteMany({ where: { clinicId: CLINIC_B, id: "patb-appt" } });
      await tx.patient.create({
        data: {
          id: "patb-appt",
          clinicId: CLINIC_B,
          fullName: "Clinic B Appt Patient",
          phoneE164: "+998907070707",
        },
      });
      const svc = await tx.service.create({
        data: {
          clinicId: CLINIC_B,
          name: "B Secret Service",
          durationMinutes: 20,
          priceUzs: 1,
          isActive: true,
          sortOrder: 1,
        },
      });
      await tx.appointment.create({
        data: {
          id: "appt-b-secret",
          clinicId: CLINIC_B,
          patientId: "patb-appt",
          serviceId: svc.id,
          startsAt: tashkentDateTime(tashkentYmd(), "10:00"),
          endsAt: tashkentDateTime(tashkentYmd(), "10:20"),
          bufferMinutes: 5,
          status: "confirmed",
          source: "manual",
        },
      });
    });

    await withClinic(owner, CLINIC_A, async (tx) => {
      const svc = await tx.service.findFirst({ where: { clinicId: CLINIC_A, isActive: true } });
      const patient = await tx.patient.findFirst({
        where: { clinicId: CLINIC_A, mergedIntoId: null },
      });
      serviceId = svc!.id;
      patientId = patient!.id;
      await tx.appointment.deleteMany({
        where: { clinicId: CLINIC_A, notes: "pr2-conflict-test" },
      });
    });
  });

  afterAll(async () => {
    await withClinic(owner, CLINIC_B, async (tx) => {
      await tx.appointment.deleteMany({ where: { clinicId: CLINIC_B } });
      await tx.service.deleteMany({ where: { clinicId: CLINIC_B, name: "B Secret Service" } });
      await tx.patient.deleteMany({ where: { id: "patb-appt" } });
    });
    await withClinic(owner, CLINIC_A, async (tx) => {
      await tx.appointment.deleteMany({
        where: { clinicId: CLINIC_A, notes: "pr2-conflict-test" },
      });
    });
    await owner.$disconnect();
    await app.$disconnect();
  });

  it("blocks Clinic A from reading Clinic B appointments", async () => {
    const leaked = await withClinic(app, CLINIC_A, async (tx) =>
      tx.appointment.findMany({ where: { id: "appt-b-secret" } }),
    );
    expect(leaked).toEqual([]);
    const visible = await withClinic(app, CLINIC_B, async (tx) =>
      tx.appointment.findMany({ where: { id: "appt-b-secret" } }),
    );
    expect(visible).toHaveLength(1);
  });

  it("returns SLOT_CONFLICT on overlapping create", async () => {
    const startAt = tashkentDateTime(tashkentYmd(), "08:00").toISOString();
    // Use a far future fixed slot within working hours tomorrow morning to avoid seed collisions
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + ((8 - tomorrow.getDay()) % 7 || 7));
    const y = tomorrow.toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" });
    // pick a Monday-Saturday
    const dateYmd = y;
    const slotStart = tashkentDateTime(dateYmd, "09:00").toISOString();

    const first = await service.create(CLINIC_A, ACTOR, {
      patientId,
      serviceId,
      startAt: slotStart,
      notes: "pr2-conflict-test",
      source: "manual",
    });
    expect(first.id).toBeTruthy();

    try {
      await service.create(CLINIC_A, ACTOR, {
        patientId,
        serviceId,
        startAt: slotStart,
        notes: "pr2-conflict-test",
        source: "manual",
      });
      expect.unreachable("expected ConflictException");
    } catch (error) {
      expect(error).toBeInstanceOf(ConflictException);
      const body = (error as ConflictException).getResponse() as { code?: string };
      expect(body.code).toBe("SLOT_CONFLICT");
    }

    void startAt;
  });
});
