import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@shifoai/db";
import { AppointmentsService } from "./appointments.service.js";

function createPrisma(clinicId: string, appointment: Record<string, unknown> | null) {
  const store = appointment ? { ...appointment } : null;
  const tx = {
    $executeRaw: vi.fn(async () => 1),
    appointment: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; clinicId: string } }) => {
        if (!store) return null;
        if (where.clinicId !== store["clinicId"] || where.id !== store["id"]) return null;
        if (where.clinicId !== clinicId) return null;
        return store;
      }),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(store!, data);
        return {
          ...store,
          patient: { fullName: "Alisher Karimov" },
          service: { name: "Plomba", durationMinutes: 30 },
        };
      }),
    },
    auditLog: { create: vi.fn(async ({ data }: { data: unknown }) => data) },
  };
  return {
    $transaction: vi.fn(async (run: (client: typeof tx) => Promise<unknown>) => run(tx)),
    __tx: tx,
    __store: store,
  } as unknown as PrismaClient & { __store: Record<string, unknown> | null };
}

describe("appointment checkout and debt settlement", () => {
  it("saves payment, debt, and clinical note for the tenant appointment", async () => {
    const prisma = createPrisma("clinic-a", {
      id: "appt-1",
      clinicId: "clinic-a",
      patientId: "p1",
      serviceId: "s1",
      startsAt: new Date("2026-12-25T05:00:00.000Z"),
      endsAt: new Date("2026-12-25T05:30:00.000Z"),
      bufferMinutes: 5,
      status: "confirmed",
      source: "manual",
      notes: null,
      cancelledReason: null,
      createdBy: "u1",
      paidAmountUzs: 0,
      debtAmountUzs: 0,
      clinicalNote: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const service = new AppointmentsService(prisma);
    const result = await service.checkout("clinic-a", "u1", "appt-1", {
      paidAmountUzs: 450_000,
      debtAmountUzs: 150_000,
      clinicalNote: "36-tishga plomba",
      complete: true,
    });
    expect(result.status).toBe("keldi");
    expect(result.paidAmountUzs).toBe(450_000);
    expect(result.debtAmountUzs).toBe(150_000);
    expect(result.clinicalNote).toBe("36-tishga plomba");
  });

  it("does not settle another clinic's appointment", async () => {
    const prisma = createPrisma("clinic-a", {
      id: "appt-b",
      clinicId: "clinic-b",
      patientId: "p2",
      serviceId: "s1",
      startsAt: new Date("2026-12-25T05:00:00.000Z"),
      endsAt: null,
      bufferMinutes: 0,
      status: "completed",
      source: "manual",
      notes: null,
      cancelledReason: null,
      createdBy: null,
      paidAmountUzs: 100_000,
      debtAmountUzs: 50_000,
      clinicalNote: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const service = new AppointmentsService(prisma);
    await expect(service.settleDebt("clinic-a", "u1", "appt-b", {})).rejects.toBeTruthy();
  });

  it("moves remaining debt into paid amount", async () => {
    const prisma = createPrisma("clinic-a", {
      id: "appt-1",
      clinicId: "clinic-a",
      patientId: "p1",
      serviceId: "s1",
      startsAt: new Date("2026-12-25T05:00:00.000Z"),
      endsAt: null,
      bufferMinutes: 0,
      status: "completed",
      source: "manual",
      notes: null,
      cancelledReason: null,
      createdBy: null,
      paidAmountUzs: 450_000,
      debtAmountUzs: 150_000,
      clinicalNote: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const service = new AppointmentsService(prisma);
    const result = await service.settleDebt("clinic-a", "u1", "appt-1", { amountUzs: 50_000 });
    expect(result.paidAmountUzs).toBe(500_000);
    expect(result.debtAmountUzs).toBe(100_000);
  });
});
