import { hash } from "@node-rs/argon2";
import { createPrismaClient } from "./client.js";
import { withClinic } from "./tenant.js";

const DEMO_EMAIL = "doctor@shifoai.uz";
const DEMO_PASSWORD = "Demo1234!";
const DEMO_CLINIC_ID = "clinic01nur";
const DEMO_USER_ID = "user01aziz";

const FAMILY_PHONE = "+998901234567";

const demoPatients = [
  {
    id: "pat01dilnoza",
    fullName: "Dilnoza Karimova",
    phoneE164: FAMILY_PHONE,
    birthYear: 1988,
    gender: "female",
    allergies: "Penitsillin",
    medicalNotes: "Doimiy bemor, ertalab qabulni afzal ko'radi.",
    familyRelation: "O'zi",
    createdAt: new Date("2025-11-01T10:00:00.000Z"),
  },
  {
    id: "pat02sardor",
    fullName: "Sardor Karimov",
    phoneE164: FAMILY_PHONE,
    birthYear: 2015,
    gender: "male",
    allergies: null,
    medicalNotes: "Ona Dilnoza bilan bir raqam.",
    familyRelation: "Farzand",
    createdAt: new Date("2025-11-01T10:05:00.000Z"),
  },
  {
    id: "pat03aziz",
    fullName: "Aziz Rahimov",
    phoneE164: "+998935551234",
    birthYear: 1990,
    gender: "male",
    allergies: "Latex",
    medicalNotes: null,
    familyRelation: "O'zi",
    createdAt: new Date("2025-12-02T09:00:00.000Z"),
  },
  {
    id: "pat04malika",
    fullName: "Malika Yusupova",
    phoneE164: "+998977778899",
    birthYear: 1995,
    gender: "female",
    allergies: null,
    medicalNotes: "Tish tozalashni har 6 oyda eslatish.",
    familyRelation: "O'zi",
    createdAt: new Date("2025-08-14T12:00:00.000Z"),
  },
  {
    id: "pat05bobur",
    fullName: "Bobur Toshmatov",
    phoneE164: "+998909998877",
    birthYear: 1982,
    gender: "male",
    allergies: null,
    medicalNotes: null,
    familyRelation: "O'zi",
    createdAt: new Date("2025-12-10T08:30:00.000Z"),
  },
  {
    id: "pat06sevara",
    fullName: "Sevara Alimova",
    phoneE164: "+998933334455",
    birthYear: 2001,
    gender: "female",
    allergies: null,
    medicalNotes: null,
    familyRelation: "O'zi",
    createdAt: new Date("2025-12-15T14:00:00.000Z"),
  },
] as const;

const demoNotes = [
  {
    id: "note01dilnoza",
    patientId: "pat01dilnoza",
    body: "Oldingi plomba yaxshi turibdi. Keyingi qabulda gigiyena tavsiya.",
  },
  {
    id: "note02dilnoza",
    patientId: "pat01dilnoza",
    body: "Penitsillinga allergiya — faqat alternativ antibiotik.",
  },
  {
    id: "note03malika",
    patientId: "pat04malika",
    body: "Return uchun eslatma yuborilgan, javob kutilyapti.",
  },
  {
    id: "note04aziz",
    patientId: "pat03aziz",
    body: "Latex allergiyasi sababli nitrile qo'lqop ishlatilsin.",
  },
] as const;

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

    await tx.patientNote.deleteMany({ where: { clinicId: DEMO_CLINIC_ID } });
    await tx.patient.deleteMany({ where: { clinicId: DEMO_CLINIC_ID } });

    for (const patient of demoPatients) {
      await tx.patient.create({
        data: {
          id: patient.id,
          clinicId: DEMO_CLINIC_ID,
          fullName: patient.fullName,
          phoneE164: patient.phoneE164,
          birthYear: patient.birthYear,
          gender: patient.gender,
          allergies: patient.allergies,
          medicalNotes: patient.medicalNotes,
          familyRelation: patient.familyRelation,
          createdAt: patient.createdAt,
          updatedAt: patient.createdAt,
        },
      });
    }

    for (const note of demoNotes) {
      await tx.patientNote.create({
        data: {
          id: note.id,
          clinicId: DEMO_CLINIC_ID,
          patientId: note.patientId,
          authorId: DEMO_USER_ID,
          body: note.body,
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
