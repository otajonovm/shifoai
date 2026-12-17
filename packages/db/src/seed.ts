import { hash } from "@node-rs/argon2";
import { createPrismaClient } from "./client.js";
import { withClinic } from "./tenant.js";

const DEMO_EMAIL = "doctor@shifoai.uz";
const DEMO_PASSWORD = "Demo1234!";
const DEMO_CLINIC_ID = "clinic01nur";
const DEMO_USER_ID = "user01aziz";

const services = [
  { name: "Konsultatsiya", durationMinutes: 20, priceUzs: 100_000, sortOrder: 1 },
  { name: "Plomba", durationMinutes: 45, priceUzs: 250_000, sortOrder: 2 },
  { name: "Tish tozalash", durationMinutes: 30, priceUzs: 180_000, sortOrder: 3 },
  { name: "Implant konsultatsiya", durationMinutes: 30, priceUzs: 150_000, sortOrder: 4 },
] as const;

type BreakRange = { start: string; end: string };

const workingHours: Array<{
  weekday: number;
  isOpen: boolean;
  startTime: string | null;
  endTime: string | null;
  breaks: BreakRange[];
}> = [
  { weekday: 1, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "13:00", end: "14:00" }] },
  { weekday: 2, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "13:00", end: "14:00" }] },
  { weekday: 3, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "13:00", end: "14:00" }] },
  { weekday: 4, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "13:00", end: "14:00" }] },
  {
    weekday: 5,
    isOpen: true,
    startTime: "09:00",
    endTime: "18:00",
    breaks: [{ start: "12:30", end: "14:30" }],
  },
  { weekday: 6, isOpen: true, startTime: "09:00", endTime: "15:00", breaks: [{ start: "13:00", end: "14:00" }] },
  { weekday: 7, isOpen: false, startTime: null, endTime: null, breaks: [] },
];

async function main(): Promise<void> {
  const databaseUrl = process.env["DIRECT_URL"] ?? process.env["DATABASE_URL"];
  if (!databaseUrl) {
    throw new Error("DIRECT_URL or DATABASE_URL is required for seed");
  }

  const prisma = createPrismaClient(databaseUrl);
  const passwordHash = await hash(DEMO_PASSWORD, {
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
    outputLen: 32,
    algorithm: 2,
  });

  await withClinic(prisma, DEMO_CLINIC_ID, async (tx) => {
    await tx.clinic.upsert({
      where: { id: DEMO_CLINIC_ID },
      create: {
        id: DEMO_CLINIC_ID,
        name: "Nur Dental",
        doctorName: "Dr. Aziz Karimov",
        phoneE164: "+998901234567",
        address: "Toshkent, Chilonzor",
        slotBufferMinutes: 5,
        timezone: "Asia/Tashkent",
      },
      update: {
        name: "Nur Dental",
        doctorName: "Dr. Aziz Karimov",
        phoneE164: "+998901234567",
        address: "Toshkent, Chilonzor",
        slotBufferMinutes: 5,
        timezone: "Asia/Tashkent",
      },
    });

    await tx.user.upsert({
      where: { id: DEMO_USER_ID },
      create: {
        id: DEMO_USER_ID,
        clinicId: DEMO_CLINIC_ID,
        role: "OWNER",
        fullName: "Dr. Aziz Karimov",
        email: DEMO_EMAIL,
        phoneE164: "+998901234567",
        passwordHash,
        isActive: true,
      },
      update: {
        clinicId: DEMO_CLINIC_ID,
        role: "OWNER",
        fullName: "Dr. Aziz Karimov",
        email: DEMO_EMAIL,
        phoneE164: "+998901234567",
        passwordHash,
        isActive: true,
      },
    });

    for (const service of services) {
      const existing = await tx.service.findFirst({
        where: { clinicId: DEMO_CLINIC_ID, name: service.name },
      });
      if (existing) {
        await tx.service.update({
          where: { id: existing.id },
          data: {
            durationMinutes: service.durationMinutes,
            priceUzs: service.priceUzs,
            isActive: true,
            sortOrder: service.sortOrder,
          },
        });
      } else {
        await tx.service.create({
          data: {
            clinicId: DEMO_CLINIC_ID,
            name: service.name,
            durationMinutes: service.durationMinutes,
            priceUzs: service.priceUzs,
            isActive: true,
            sortOrder: service.sortOrder,
          },
        });
      }
    }

    for (const day of workingHours) {
      await tx.workingHours.upsert({
        where: {
          clinicId_weekday: {
            clinicId: DEMO_CLINIC_ID,
            weekday: day.weekday,
          },
        },
        create: {
          clinicId: DEMO_CLINIC_ID,
          weekday: day.weekday,
          isOpen: day.isOpen,
          startTime: day.startTime,
          endTime: day.endTime,
          breaks: day.breaks,
        },
        update: {
          isOpen: day.isOpen,
          startTime: day.startTime,
          endTime: day.endTime,
          breaks: day.breaks,
        },
      });
    }
  });

  await prisma.$disconnect();
}

main().catch(async (error: unknown) => {
  console.error(error instanceof Error ? error.message : "Seed failed");
  process.exitCode = 1;
});
