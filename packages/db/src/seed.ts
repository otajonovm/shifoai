import { hash } from "@node-rs/argon2";
import { config } from "dotenv";
import { resolve } from "node:path";
import { createPrismaClient } from "./client.js";
import { withClinic } from "./tenant.js";

config({ path: resolve(process.cwd(), "../../.env") });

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
        slug: "nur-dental",
        name: "Nur Dental",
        doctorName: "Dr. Aziz Karimov",
        phoneE164: "+998901234567",
        address: "Toshkent, Chilonzor",
        slotBufferMinutes: 5,
        timezone: "Asia/Tashkent",
      },
      update: {
        slug: "nur-dental",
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

    await tx.notificationDelivery.deleteMany({ where: { clinicId: DEMO_CLINIC_ID } });
    await tx.aiRun.deleteMany({ where: { clinicId: DEMO_CLINIC_ID } });
    await tx.message.deleteMany({ where: { clinicId: DEMO_CLINIC_ID } });
    await tx.conversation.deleteMany({ where: { clinicId: DEMO_CLINIC_ID } });
    await tx.channelConnection.deleteMany({ where: { clinicId: DEMO_CLINIC_ID } });
    await tx.appointment.deleteMany({ where: { clinicId: DEMO_CLINIC_ID } });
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

    const serviceRows = await tx.service.findMany({
      where: { clinicId: DEMO_CLINIC_ID, isActive: true },
      orderBy: { sortOrder: "asc" },
    });
    const byName = Object.fromEntries(serviceRows.map((s) => [s.name, s]));

    const todayParts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Tashkent",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const todayMap = Object.fromEntries(
      todayParts.filter((p) => p.type !== "literal").map((p) => [p.type, p.value]),
    );
    const todayYmd = `${todayMap.year}-${todayMap.month}-${todayMap.day}`;

    function at(ymd: string, hm: string): Date {
      return new Date(`${ymd}T${hm}:00+05:00`);
    }
    function addDaysYmd(ymd: string, days: number): string {
      const base = new Date(`${ymd}T12:00:00+05:00`);
      base.setUTCDate(base.getUTCDate() + days);
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Tashkent",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(base);
      const map = Object.fromEntries(
        parts.filter((p) => p.type !== "literal").map((p) => [p.type, p.value]),
      );
      return `${map.year}-${map.month}-${map.day}`;
    }

    const konsult = byName["Konsultatsiya"]!;
    const plomba = byName["Plomba"]!;
    const tozalash = byName["Tish tozalash"]!;
    const implant = byName["Implant konsultatsiya"]!;

    type SeedAppt = {
      id: string;
      patientId: string;
      serviceId: string;
      duration: number;
      ymd: string;
      hm: string;
      status: "scheduled" | "confirmed" | "completed" | "cancelled" | "no_show";
      notes?: string;
    };

    const seedAppointments: SeedAppt[] = [
      {
        id: "appt01today",
        patientId: "pat01dilnoza",
        serviceId: plomba.id,
        duration: plomba.durationMinutes,
        ymd: todayYmd,
        hm: "09:00",
        status: "confirmed",
        notes: "Plomba nazorati",
      },
      {
        id: "appt02today",
        patientId: "pat05bobur",
        serviceId: tozalash.id,
        duration: tozalash.durationMinutes,
        ymd: todayYmd,
        hm: "10:00",
        status: "confirmed",
      },
      {
        id: "appt03today",
        patientId: "pat04malika",
        serviceId: konsult.id,
        duration: konsult.durationMinutes,
        ymd: todayYmd,
        hm: "11:30",
        status: "scheduled",
      },
      {
        id: "appt04today",
        patientId: "pat03aziz",
        serviceId: konsult.id,
        duration: konsult.durationMinutes,
        ymd: todayYmd,
        hm: "14:00",
        status: "no_show",
        notes: "Kelmadi — Return",
      },
      {
        id: "appt05today",
        patientId: "pat06sevara",
        serviceId: implant.id,
        duration: implant.durationMinutes,
        ymd: todayYmd,
        hm: "16:00",
        status: "cancelled",
        notes: "Bemori so'roviga ko'ra bekor",
      },
      {
        id: "appt06today",
        patientId: "pat02sardor",
        serviceId: konsult.id,
        duration: konsult.durationMinutes,
        ymd: todayYmd,
        hm: "15:00",
        status: "completed",
      },
      {
        id: "appt07week",
        patientId: "pat01dilnoza",
        serviceId: tozalash.id,
        duration: tozalash.durationMinutes,
        ymd: addDaysYmd(todayYmd, 1),
        hm: "10:00",
        status: "confirmed",
      },
      {
        id: "appt08week",
        patientId: "pat04malika",
        serviceId: plomba.id,
        duration: plomba.durationMinutes,
        ymd: addDaysYmd(todayYmd, 2),
        hm: "09:00",
        status: "scheduled",
      },
      {
        id: "appt09week",
        patientId: "pat03aziz",
        serviceId: konsult.id,
        duration: konsult.durationMinutes,
        ymd: addDaysYmd(todayYmd, 3),
        hm: "11:00",
        status: "confirmed",
      },
      {
        id: "appt10week",
        patientId: "pat05bobur",
        serviceId: tozalash.id,
        duration: tozalash.durationMinutes,
        ymd: addDaysYmd(todayYmd, -1),
        hm: "09:30",
        status: "completed",
      },
    ];

    for (const appt of seedAppointments) {
      const startsAt = at(appt.ymd, appt.hm);
      const endsAt = new Date(startsAt.getTime() + appt.duration * 60_000);
      await tx.appointment.create({
        data: {
          id: appt.id,
          clinicId: DEMO_CLINIC_ID,
          patientId: appt.patientId,
          serviceId: appt.serviceId,
          startsAt,
          endsAt,
          bufferMinutes: 5,
          status: appt.status,
          source: "manual",
          notes: appt.notes ?? null,
          cancelledReason: appt.status === "cancelled" ? "Bemori bekor qildi" : null,
          createdBy: DEMO_USER_ID,
        },
      });
    }

    await tx.channelConnection.create({
      data: {
        id: "chconn01tg",
        clinicId: DEMO_CLINIC_ID,
        channel: "telegram_business",
        businessConnectionId: "biz_demo_nur",
        botUsername: "shifoai_demo_bot",
        status: "active",
      },
    });

    const now = new Date();
    const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);

    const seedChats: Array<{
      id: string;
      patientId: string;
      channel: "telegram_business" | "demo";
      externalChatId: string;
      externalUserName: string;
      status: "ai_active" | "handed_off" | "resolved";
      handoffReason?: string;
      unreadCount: number;
      messages: Array<{
        id: string;
        direction: "inbound" | "outbound";
        senderType: "patient" | "ai" | "doctor" | "system";
        body: string;
        minutesAgo: number;
        metadata?: Record<string, string | boolean>;
      }>;
    }> = [
      {
        id: "conv01booking",
        patientId: "pat01dilnoza",
        channel: "telegram_business",
        externalChatId: "tg_dilnoza",
        externalUserName: "Dilnoza K.",
        status: "ai_active",
        unreadCount: 0,
        messages: [
          {
            id: "msg01a",
            direction: "inbound",
            senderType: "patient",
            body: "Assalomu alaykum! Ertaga plomba uchun bo'sh vaqt bormi?",
            minutesAgo: 40,
          },
          {
            id: "msg01b",
            direction: "outbound",
            senderType: "ai",
            body: "Assalomu alaykum, Dilnoza! 18-dekabr uchun 10:00 va 11:30 bo'sh. Qaysi vaqt qulay?",
            minutesAgo: 38,
          },
          {
            id: "msg01c",
            direction: "inbound",
            senderType: "patient",
            body: "10:00 bo'lsin, rahmat.",
            minutesAgo: 35,
          },
        ],
      },
      {
        id: "conv02handoff",
        patientId: "pat05bobur",
        channel: "telegram_business",
        externalChatId: "tg_bobur",
        externalUserName: "Bobur T.",
        status: "handed_off",
        handoffReason: "Narx muzokarasi — shifokor javobi kerak",
        unreadCount: 2,
        messages: [
          {
            id: "msg02a",
            direction: "inbound",
            senderType: "patient",
            body: "Implant konsultatsiya 450 000 so'm deb yozilgan. Chegirma bo'ladimi?",
            minutesAgo: 25,
          },
          {
            id: "msg02b",
            direction: "outbound",
            senderType: "ai",
            body: "Bu savol uchun shifokorga uzataman — u tez orada javob beradi.",
            minutesAgo: 24,
          },
          {
            id: "msg02c",
            direction: "inbound",
            senderType: "patient",
            body: "Kutaman, rahmat.",
            minutesAgo: 20,
          },
        ],
      },
      {
        id: "conv03emergency",
        patientId: "pat03aziz",
        channel: "telegram_business",
        externalChatId: "tg_aziz",
        externalUserName: "Aziz R.",
        status: "handed_off",
        handoffReason: "Favqulodda holat — 103",
        unreadCount: 1,
        messages: [
          {
            id: "msg03a",
            direction: "inbound",
            senderType: "patient",
            body: "Yuzim qattiq shishib, nafas olish qiyin! Nima qilay?",
            minutesAgo: 12,
            metadata: { emergency: true, reason: "red_flag_dental_medical" },
          },
          {
            id: "msg03b",
            direction: "outbound",
            senderType: "ai",
            body: "Bu holatda darhol 103 (Tez yordam) ga qo'ng'iroq qiling. Men shifokorga uzataman.",
            minutesAgo: 11,
            metadata: { emergency: true },
          },
        ],
      },
      {
        id: "conv04resolved",
        patientId: "pat04malika",
        channel: "telegram_business",
        externalChatId: "tg_malika",
        externalUserName: "Malika Y.",
        status: "resolved",
        unreadCount: 0,
        messages: [
          {
            id: "msg04a",
            direction: "inbound",
            senderType: "patient",
            body: "Здравствуйте, подскажите адрес клиники?",
            minutesAgo: 180,
          },
          {
            id: "msg04b",
            direction: "outbound",
            senderType: "ai",
            body: "Здравствуйте! Мы в Ташкенте, Чиланзар. Запись тоже могу оформить.",
            minutesAgo: 178,
          },
          {
            id: "msg04c",
            direction: "outbound",
            senderType: "doctor",
            body: "Manzilni yubordim, rahmat!",
            minutesAgo: 170,
          },
        ],
      },
      {
        id: "conv05demo",
        patientId: "pat06sevara",
        channel: "demo",
        externalChatId: "demo-ai-test",
        externalUserName: "AI sinov bemori",
        status: "ai_active",
        unreadCount: 0,
        messages: [
          {
            id: "msg05a",
            direction: "inbound",
            senderType: "patient",
            body: "Salom, xizmatlar ro'yxatini ko'rsatib bering.",
            minutesAgo: 5,
          },
          {
            id: "msg05b",
            direction: "outbound",
            senderType: "ai",
            body: "Albatta! Konsultatsiya, plomba, tozalash va implant konsultatsiya mavjud.",
            minutesAgo: 4,
          },
        ],
      },
    ];

    for (const chat of seedChats) {
      const lastAt = minutesAgo(Math.min(...chat.messages.map((m) => m.minutesAgo)));
      const lastPatient = chat.messages
        .filter((m) => m.senderType === "patient")
        .sort((a, b) => a.minutesAgo - b.minutesAgo)[0];
      await tx.conversation.create({
        data: {
          id: chat.id,
          clinicId: DEMO_CLINIC_ID,
          patientId: chat.patientId,
          channel: chat.channel,
          externalChatId: chat.externalChatId,
          externalBusinessConnectionId:
            chat.channel === "telegram_business" ? "biz_demo_nur" : null,
          externalUserName: chat.externalUserName,
          status: chat.status,
          handoffReason: chat.handoffReason ?? null,
          handoffAt: chat.status === "handed_off" ? minutesAgo(15) : null,
          lastPatientMessageAt: lastPatient ? minutesAgo(lastPatient.minutesAgo) : null,
          lastMessageAt: lastAt,
          unreadCount: chat.unreadCount,
        },
      });
      for (const msg of chat.messages) {
        await tx.message.create({
          data: {
            id: msg.id,
            clinicId: DEMO_CLINIC_ID,
            conversationId: chat.id,
            direction: msg.direction,
            senderType: msg.senderType,
            body: msg.body,
            externalMessageId: `${chat.id}_${msg.id}`,
            metadata: msg.metadata ?? {},
            createdAt: minutesAgo(msg.minutesAgo),
          },
        });
      }
    }

    await tx.aiRun.createMany({
      data: [
        {
          id: "airun01ok",
          clinicId: DEMO_CLINIC_ID,
          conversationId: "conv01booking",
          kind: "conversation_turn",
          provider: "gemini",
          model: "gemini-2.5-flash",
          promptTokens: 420,
          completionTokens: 180,
          totalTokens: 600,
          inputTokens: 420,
          outputTokens: 180,
          estimatedCostUsd: 0.000171,
          latencyMs: 890,
          status: "success",
          createdAt: minutesAgo(40),
        },
        {
          id: "airun02ok",
          clinicId: DEMO_CLINIC_ID,
          conversationId: "conv05demo",
          kind: "conversation_turn",
          provider: "mock",
          model: "mock",
          promptTokens: 30,
          completionTokens: 20,
          totalTokens: 50,
          inputTokens: 30,
          outputTokens: 20,
          estimatedCostUsd: 0,
          latencyMs: 12,
          status: "success",
          createdAt: minutesAgo(4),
        },
        {
          id: "airun03limit",
          clinicId: DEMO_CLINIC_ID,
          conversationId: "conv02handoff",
          kind: "conversation_turn",
          provider: "gemini",
          model: "gemini-2.5-flash",
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          estimatedCostUsd: 0,
          latencyMs: 0,
          status: "rate_limited",
          errorCode: "DAILY_AI_RUN_LIMIT",
          createdAt: minutesAgo(90),
        },
      ],
    });

    await tx.notificationDelivery.createMany({
      data: [
        {
          id: "ndel01book",
          clinicId: DEMO_CLINIC_ID,
          eventType: "new_ai_booking",
          channel: "DOCTOR_TELEGRAM",
          recipientId: null,
          payloadSummary: "✅ AI yangi qabul yozdi",
          status: "skipped",
          attempts: 1,
          lastError: "DOCTOR_BOT_TOKEN not configured",
          createdAt: minutesAgo(35),
        },
        {
          id: "ndel02hand",
          clinicId: DEMO_CLINIC_ID,
          eventType: "handoff_requested",
          channel: "DOCTOR_TELEGRAM",
          recipientId: null,
          payloadSummary: "✋ Sizni kutmoqda",
          status: "skipped",
          attempts: 1,
          lastError: "DOCTOR_BOT_TOKEN not configured",
          createdAt: minutesAgo(20),
        },
        {
          id: "ndel03103",
          clinicId: DEMO_CLINIC_ID,
          eventType: "emergency_103",
          channel: "DOCTOR_TELEGRAM",
          recipientId: null,
          payloadSummary: "🚨 103 — shoshilinch holat",
          status: "skipped",
          attempts: 1,
          lastError: "DOCTOR_BOT_TOKEN not configured",
          createdAt: minutesAgo(11),
        },
      ],
    });
  });

  await prisma.$disconnect();
}

main().catch(async (error: unknown) => {
  console.error(error instanceof Error ? error.message : "Seed failed");
  process.exitCode = 1;
});
