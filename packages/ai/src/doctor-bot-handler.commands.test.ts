import { afterEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@shifoai/db";
import { handleDoctorBotUpdate } from "./doctor-bot-handler.js";
import {
  parseDoctorCommandWithGemini,
  type DoctorCommandParseInput,
} from "./doctor-command-parse.js";
import { MemoryDoctorPendingStore } from "./doctor-pending.js";
import { normalizeAiBookingPhone } from "./phone.js";

const BOT_TOKEN = "doctor-bot-token-secret";
const CHAT_ID = 4242;
const TELEGRAM_USER_ID = 9001;
const CLINIC_ID = "clinic01nur";
const USER_ID = "user01aziz";
const SERVICE_ID = "svc01plomba0001";
const PATIENT_ID = "pat01alisher001";
const APPT_ID = "appt01today0001";
const CONV_ID = "conv01handoff01";

type AppointmentRow = {
  id: string;
  clinicId: string;
  patientId: string;
  serviceId: string | null;
  startsAt: Date;
  endsAt: Date | null;
  bufferMinutes: number;
  status: "scheduled" | "confirmed" | "completed" | "cancelled" | "no_show";
  paidAmountUzs: number;
  debtAmountUzs: number;
  clinicalNote: string | null;
  patient: { fullName: string; phoneE164: string | null };
  service: { name: string; durationMinutes: number } | null;
};

function telegramFetch(handler?: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  return vi.fn(async (input: string, init?: RequestInit) => {
    if (handler) return handler(String(input), init);
    return new Response("{}", { status: 200 });
  });
}

function sentPayloads(fetchFn: ReturnType<typeof telegramFetch>) {
  return fetchFn.mock.calls
    .filter(([url]) => String(url).includes("/sendMessage"))
    .map(([, init]) => JSON.parse(String(init?.body)) as { text?: string; reply_markup?: unknown });
}

function sentTexts(fetchFn: ReturnType<typeof telegramFetch>): string[] {
  return sentPayloads(fetchFn).map((body) => body.text ?? "");
}

function createClinicPrisma(overrides?: {
  linked?: boolean;
  appointments?: AppointmentRow[];
}) {
  const patients: Array<{
    id: string;
    clinicId: string;
    fullName: string;
    phoneE164: string | null;
    medicalNotes: string | null;
    mergedIntoId: string | null;
  }> = [
    {
      id: PATIENT_ID,
      clinicId: CLINIC_ID,
      fullName: "Alisher Karimov",
      phoneE164: "+998901234567",
      medicalNotes: "Allergiya yo'q",
      mergedIntoId: null,
    },
  ];
  const appointments: AppointmentRow[] = overrides?.appointments ?? [
    {
      id: APPT_ID,
      clinicId: CLINIC_ID,
      patientId: PATIENT_ID,
      serviceId: SERVICE_ID,
      startsAt: new Date("2026-12-25T05:00:00.000Z"),
      endsAt: new Date("2026-12-25T05:30:00.000Z"),
      bufferMinutes: 5,
      status: "confirmed",
      paidAmountUzs: 0,
      debtAmountUzs: 0,
      clinicalNote: null,
      patient: { fullName: "Alisher Karimov", phoneE164: "+998901234567" },
      service: { name: "Plomba", durationMinutes: 30 },
    },
  ];
  const conversations = [
    {
      id: CONV_ID,
      clinicId: CLINIC_ID,
      patientId: PATIENT_ID,
      status: "handed_off" as const,
      unreadCount: 2,
      lastMessageAt: new Date("2026-12-25T04:00:00.000Z"),
      externalUserName: "Alisher",
      handoffReason: "AI pauza",
      handoffAt: new Date(),
      patient: { fullName: "Alisher Karimov" },
    },
  ];
  const audit: unknown[] = [];

  const tx = {
    $executeRaw: vi.fn(async () => 1),
    clinic: {
      findFirst: vi.fn(async () => ({
        id: CLINIC_ID,
        name: "Nur Dental",
        slotBufferMinutes: 5,
      })),
    },
    service: {
      findMany: vi.fn(async () => [
        { id: SERVICE_ID, name: "Plomba", durationMinutes: 30, sortOrder: 0, isActive: true },
      ]),
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === SERVICE_ID
          ? { id: SERVICE_ID, name: "Plomba", durationMinutes: 30, isActive: true }
          : null,
      ),
    },
    workingHours: {
      findMany: vi.fn(async () =>
        [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
          weekday,
          isOpen: true,
          startTime: "09:00",
          endTime: "18:00",
          breaks: [],
        })),
      ),
    },
    appointment: {
      findMany: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) => {
        return appointments.filter((row) => {
          if (where?.clinicId && row.clinicId !== where.clinicId) return false;
          if (where?.patientId && row.patientId !== where.patientId) return false;
          const status = where?.status as { not?: string; in?: string[] } | string | undefined;
          if (typeof status === "string" && row.status !== status) return false;
          if (status && typeof status === "object" && status.not && row.status === status.not) return false;
          if (status && typeof status === "object" && status.in && !status.in.includes(row.status)) return false;
          const startsAt = where?.startsAt as { gte?: Date; lte?: Date } | undefined;
          if (startsAt?.gte && row.startsAt < startsAt.gte) return false;
          if (startsAt?.lte && row.startsAt > startsAt.lte) return false;
          return true;
        });
      }),
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) =>
        appointments.find((row) => row.id === where.id) ?? null,
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row: AppointmentRow = {
          id: `appt${appointments.length + 1}created`,
          clinicId: CLINIC_ID,
          patientId: String(data["patientId"]),
          serviceId: String(data["serviceId"]),
          startsAt: data["startsAt"] as Date,
          endsAt: data["endsAt"] as Date,
          bufferMinutes: Number(data["bufferMinutes"] ?? 5),
          status: "scheduled",
          paidAmountUzs: 0,
          debtAmountUzs: 0,
          clinicalNote: null,
          patient: patients.find((item) => item.id === data["patientId"]) ?? {
            fullName: "Yangi",
            phoneE164: null,
          },
          service: { name: "Plomba", durationMinutes: 30 },
        };
        appointments.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = appointments.find((item) => item.id === where.id);
        if (!row) return null;
        Object.assign(row, data);
        return row;
      }),
    },
    patient: {
      findMany: vi.fn(async () => patients),
      create: vi.fn(async ({ data }: { data: { fullName: string; phoneE164?: string | null } }) => {
        const row = {
          id: `pat${patients.length + 1}created`,
          clinicId: CLINIC_ID,
          fullName: data.fullName,
          phoneE164: data.phoneE164 ?? null,
          medicalNotes: null as string | null,
          mergedIntoId: null,
        };
        patients.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = patients.find((item) => item.id === where.id);
        if (!row) return null;
        Object.assign(row, data);
        return row;
      }),
    },
    conversation: {
      findMany: vi.fn(async () => conversations),
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) =>
        conversations.find((row) => row.id === where.id) ?? null,
      ),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = conversations.find((item) => item.id === where.id);
        if (!row) return null;
        Object.assign(row, data);
        return row;
      }),
    },
    auditLog: {
      create: vi.fn(async ({ data }: { data: unknown }) => {
        audit.push(data);
        return data;
      }),
    },
  };

  const prisma = {
    $queryRaw: vi.fn(async () =>
      overrides?.linked === false
        ? []
        : [
            {
              user_id: USER_ID,
              clinic_id: CLINIC_ID,
              role: "OWNER",
              telegram_chat_id: BigInt(CHAT_ID),
            },
          ],
    ),
    $transaction: vi.fn(async (run: (client: typeof tx) => Promise<unknown>) => run(tx)),
    doctorBotPendingAction: {},
    __tx: tx,
    __appointments: appointments,
    __patients: patients,
    __conversations: conversations,
  };

  return prisma as unknown as PrismaClient & {
    __tx: typeof tx;
    __appointments: AppointmentRow[];
    __patients: typeof patients;
    __conversations: typeof conversations;
  };
}

describe("doctor bot voice and text commands", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("asks unlinked users to connect when they send voice or text", async () => {
    const prisma = createClinicPrisma({ linked: false });
    const fetchFn = telegramFetch();
    await handleDoctorBotUpdate({
      prisma,
      update: {
        update_id: 11,
        message: {
          message_id: 1,
          text: "Bugungi qabullar",
          chat: { id: CHAT_ID },
          from: { id: TELEGRAM_USER_ID },
        },
      },
      token: BOT_TOKEN,
      fetchFn: fetchFn as unknown as typeof fetch,
      pendingStore: new MemoryDoctorPendingStore(),
    });
    expect(sentTexts(fetchFn)[0]).toContain("ulanmagan");
  });

  it("downloads voice, sends typing, and parses Gemini audio inline", async () => {
    const prisma = createClinicPrisma();
    const audioBytes = new Uint8Array([1, 2, 3, 4]);
    const fetchFn = telegramFetch(async (url) => {
      if (url.includes("/getFile")) {
        return new Response(JSON.stringify({ ok: true, result: { file_path: "voice/file.ogg", file_size: 4 } }), {
          status: 200,
        });
      }
      if (url.includes("/file/bot")) {
        expect(url).toContain(BOT_TOKEN);
        return new Response(audioBytes, { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });
    const parseCommand = vi.fn(async (input: { audio?: { bytes: Uint8Array; mimeType: string } }) => {
      expect(input.audio?.mimeType).toBe("audio/ogg");
      expect(input.audio?.bytes).toEqual(audioBytes);
      return {
        language: "uz" as const,
        transcript: "Bugungi qabullar",
        intent: "schedule_lookup" as const,
        missing: [],
        args: { date: "2026-12-25" },
      };
    });

    await handleDoctorBotUpdate({
      prisma,
      update: {
        update_id: 12,
        message: {
          message_id: 2,
          chat: { id: CHAT_ID },
          from: { id: TELEGRAM_USER_ID },
          voice: { file_id: "voice-file-1", duration: 4, mime_type: "audio/ogg", file_size: 4 },
        },
      },
      token: BOT_TOKEN,
      fetchFn: fetchFn as unknown as typeof fetch,
      parseCommand,
      pendingStore: new MemoryDoctorPendingStore(),
      now: new Date("2026-12-25T06:00:00.000Z"),
    });

    expect(fetchFn.mock.calls.some(([url]) => String(url).includes("/sendChatAction"))).toBe(true);
    expect(parseCommand).toHaveBeenCalledTimes(1);
    expect(sentTexts(fetchFn).join("\n")).toContain("Alisher Karimov");
    expect(sentTexts(fetchFn).join("\n")).toContain("🎙");
    const logged = JSON.stringify(fetchFn.mock.calls);
    expect(logged).not.toContain("voice/file.ogg?token");
  });

  it("rejects oversized or too-long voice messages", async () => {
    const prisma = createClinicPrisma();
    const fetchFn = telegramFetch();
    await handleDoctorBotUpdate({
      prisma,
      update: {
        update_id: 13,
        message: {
          message_id: 3,
          chat: { id: CHAT_ID },
          from: { id: TELEGRAM_USER_ID },
          voice: { file_id: "voice-file-2", duration: 180, file_size: 1000 },
        },
      },
      token: BOT_TOKEN,
      fetchFn: fetchFn as unknown as typeof fetch,
      parseCommand: vi.fn(),
      pendingStore: new MemoryDoctorPendingStore(),
    });
    expect(sentTexts(fetchFn)[0]).toContain("uzun");
  });

  it("lists free slots, patient info, and handoff chats without confirmation", async () => {
    const prisma = createClinicPrisma();
    const fetchFn = telegramFetch();
    const cases: Array<{ text: string; parse: () => Promise<Record<string, unknown>>; expectText: string }> = [
      {
        text: "Ertaga bo'sh vaqtlar",
        parse: async () => ({
          language: "uz",
          transcript: "Ertaga bo'sh vaqtlar",
          intent: "free_slots",
          missing: [],
          args: { date: "2026-12-26" },
        }),
        expectText: "Bo'sh vaqtlar 2026-12-26",
      },
      {
        text: "Alisher haqida",
        parse: async () => ({
          language: "uz",
          transcript: "Alisher haqida",
          intent: "patient_search",
          missing: [],
          args: { patientName: "Alisher" },
        }),
        expectText: "Alisher Karimov",
      },
      {
        text: "Kim kutmoqda",
        parse: async () => ({
          language: "uz",
          transcript: "Kim kutmoqda",
          intent: "conversations",
          missing: [],
          args: {},
        }),
        expectText: "AI pauza",
      },
    ];
    for (const item of cases) {
      fetchFn.mockClear();
      await handleDoctorBotUpdate({
        prisma,
        update: {
          update_id: 30,
          message: {
            message_id: 11,
            text: item.text,
            chat: { id: CHAT_ID },
            from: { id: TELEGRAM_USER_ID },
          },
        },
        token: BOT_TOKEN,
        fetchFn: fetchFn as unknown as typeof fetch,
        pendingStore: new MemoryDoctorPendingStore(),
        parseCommand: item.parse as never,
        now: new Date("2026-12-25T06:00:00.000Z"),
      });
      expect(sentTexts(fetchFn)[0]).toContain(item.expectText);
      expect(sentPayloads(fetchFn)[0]?.reply_markup).toBeUndefined();
    }
  });

  it("runs read-only text commands immediately", async () => {
    const prisma = createClinicPrisma();
    const fetchFn = telegramFetch();
    await handleDoctorBotUpdate({
      prisma,
      update: {
        update_id: 14,
        message: {
          message_id: 4,
          text: "Bugungi xulosa",
          chat: { id: CHAT_ID },
          from: { id: TELEGRAM_USER_ID },
        },
      },
      token: BOT_TOKEN,
      fetchFn: fetchFn as unknown as typeof fetch,
      pendingStore: new MemoryDoctorPendingStore(),
      parseCommand: async () => ({
        language: "uz",
        transcript: "Bugungi xulosa",
        intent: "daily_summary",
        missing: [],
        args: { date: "2026-12-25" },
      }),
    });
    expect(sentTexts(fetchFn)[0]).toContain("Xulosa 2026-12-25");
    expect(sentPayloads(fetchFn)[0]?.reply_markup).toBeUndefined();
  });

  it("asks for missing date and time instead of inventing a slot", async () => {
    const prisma = createClinicPrisma();
    const fetchFn = telegramFetch();
    await handleDoctorBotUpdate({
      prisma,
      update: {
        update_id: 15,
        message: {
          message_id: 5,
          text: "Alisher akaga plomba yozib qo'y",
          chat: { id: CHAT_ID },
          from: { id: TELEGRAM_USER_ID },
        },
      },
      token: BOT_TOKEN,
      fetchFn: fetchFn as unknown as typeof fetch,
      pendingStore: new MemoryDoctorPendingStore(),
      parseCommand: async () => ({
        language: "uz",
        transcript: "Alisher akaga plomba yozib qo'y",
        intent: "create_appointment",
        missing: ["date", "time"],
        args: { patientName: "Alisher", serviceName: "Plomba" },
      }),
    });
    expect(sentTexts(fetchFn)[0]).toMatch(/sana|vaqt/);
    expect(prisma.__appointments).toHaveLength(1);
  });

  it("creates a pending confirmation and writes only after the same doctor confirms", async () => {
    const prisma = createClinicPrisma({ appointments: [] });
    const store = new MemoryDoctorPendingStore();
    const fetchFn = telegramFetch();
    await handleDoctorBotUpdate({
      prisma,
      update: {
        update_id: 16,
        message: {
          message_id: 6,
          text: "Alisherni ertaga 10:00 ga plomba, telefon 90 123 45 67",
          chat: { id: CHAT_ID },
          from: { id: TELEGRAM_USER_ID },
        },
      },
      token: BOT_TOKEN,
      fetchFn: fetchFn as unknown as typeof fetch,
      pendingStore: store,
      parseCommand: async () => ({
        language: "uz",
        transcript: "Alisherni ertaga 10:00 ga plomba",
        intent: "create_appointment",
        missing: [],
        args: {
          patientName: "Alisher Karimov",
          phone: "90 123 45 67",
          serviceName: "Plomba",
          date: "2026-12-26",
          time: "10:00",
        },
      }),
    });

    expect(prisma.__appointments).toHaveLength(0);
    const confirm = sentPayloads(fetchFn)[0];
    expect(confirm?.text).toContain("Yangi qabul");
    expect(confirm?.text).toContain("+998901234567");
    const markup = confirm?.reply_markup as {
      inline_keyboard: Array<Array<{ callback_data: string; text: string }>>;
    };
    expect(markup.inline_keyboard[0]?.[0]?.text).toBe("✅ Tasdiqlash");
    const pendingId = markup.inline_keyboard[0]?.[0]?.callback_data.split(":")[2];
    expect(pendingId).toBeTruthy();

    const strangerFetch = telegramFetch();
    await handleDoctorBotUpdate({
      prisma: createClinicPrisma({ appointments: [] }),
      update: {
        update_id: 17,
        callback_query: {
          id: "cb-wrong",
          data: `v1:pend:${pendingId}:ok`,
          from: { id: 1111 },
          message: { message_id: 6, text: confirm?.text, chat: { id: CHAT_ID } },
        },
      },
      token: BOT_TOKEN,
      fetchFn: strangerFetch as unknown as typeof fetch,
      pendingStore: store,
    });
    expect(prisma.__appointments).toHaveLength(0);

    await handleDoctorBotUpdate({
      prisma,
      update: {
        update_id: 18,
        callback_query: {
          id: "cb-ok",
          data: `v1:pend:${pendingId}:ok`,
          from: { id: TELEGRAM_USER_ID },
          message: { message_id: 6, text: confirm?.text, chat: { id: CHAT_ID } },
        },
      },
      token: BOT_TOKEN,
      fetchFn: fetchFn as unknown as typeof fetch,
      pendingStore: store,
    });
    expect(prisma.__appointments).toHaveLength(1);

    await handleDoctorBotUpdate({
      prisma,
      update: {
        update_id: 19,
        callback_query: {
          id: "cb-again",
          data: `v1:pend:${pendingId}:ok`,
          from: { id: TELEGRAM_USER_ID },
          message: { message_id: 6, text: confirm?.text, chat: { id: CHAT_ID } },
        },
      },
      token: BOT_TOKEN,
      fetchFn: fetchFn as unknown as typeof fetch,
      pendingStore: store,
    });
    expect(prisma.__appointments).toHaveLength(1);
  });

  it("cancels a pending action without writing", async () => {
    const prisma = createClinicPrisma({ appointments: [] });
    const store = new MemoryDoctorPendingStore();
    const fetchFn = telegramFetch();
    await handleDoctorBotUpdate({
      prisma,
      update: {
        update_id: 20,
        message: {
          message_id: 7,
          text: "Yangi bemor Dilnoza",
          chat: { id: CHAT_ID },
          from: { id: TELEGRAM_USER_ID },
        },
      },
      token: BOT_TOKEN,
      fetchFn: fetchFn as unknown as typeof fetch,
      pendingStore: store,
      parseCommand: async () => ({
        language: "uz",
        transcript: "Yangi bemor Dilnoza",
        intent: "upsert_patient",
        missing: [],
        args: { patientName: "Dilnoza Yusupova", phone: "901112233" },
      }),
    });
    const markup = sentPayloads(fetchFn)[0]?.reply_markup as {
      inline_keyboard: Array<Array<{ callback_data: string }>>;
    };
    const pendingId = markup.inline_keyboard[0]?.[1]?.callback_data.split(":")[2];
    await handleDoctorBotUpdate({
      prisma,
      update: {
        update_id: 21,
        callback_query: {
          id: "cb-no",
          data: `v1:pend:${pendingId}:no`,
          from: { id: TELEGRAM_USER_ID },
          message: { message_id: 7, text: "Yangi bemor", chat: { id: CHAT_ID } },
        },
      },
      token: BOT_TOKEN,
      fetchFn: fetchFn as unknown as typeof fetch,
      pendingStore: store,
    });
    expect(prisma.__patients).toHaveLength(1);
  });

  it("treats expired pending actions as unusable", async () => {
    const store = new MemoryDoctorPendingStore();
    const created = await store.create({
      clinicId: CLINIC_ID,
      userId: USER_ID,
      telegramUserId: TELEGRAM_USER_ID,
      telegramChatId: String(CHAT_ID),
      payload: {
        language: "uz",
        intent: "cancel_appointment",
        summary: "Bekor",
        cancelAppointment: { appointmentId: APPT_ID },
      },
      now: new Date(Date.now() - 16 * 60 * 1000),
    });
    const prisma = createClinicPrisma();
    const fetchFn = telegramFetch();
    await handleDoctorBotUpdate({
      prisma,
      update: {
        update_id: 22,
        callback_query: {
          id: "cb-exp",
          data: `v1:pend:${created.id}:ok`,
          from: { id: TELEGRAM_USER_ID },
          message: { message_id: 8, text: "Bekor", chat: { id: CHAT_ID } },
        },
      },
      token: BOT_TOKEN,
      fetchFn: fetchFn as unknown as typeof fetch,
      pendingStore: store,
    });
    expect(prisma.__appointments[0]?.status).toBe("confirmed");
    const edited = fetchFn.mock.calls
      .filter(([url]) => String(url).includes("/editMessageText"))
      .map(([, init]) => JSON.parse(String(init?.body)) as { text?: string });
    expect(edited.some((body) => body.text?.includes("muddati"))).toBe(true);
  });

  it("keeps /today working for a linked doctor", async () => {
    const prisma = createClinicPrisma();
    const fetchFn = telegramFetch();
    await handleDoctorBotUpdate({
      prisma,
      update: {
        update_id: 23,
        message: {
          message_id: 9,
          text: "/today",
          chat: { id: CHAT_ID },
          from: { id: TELEGRAM_USER_ID },
        },
      },
      token: BOT_TOKEN,
      webAppUrl: "https://app.shifoai.uz",
      fetchFn: fetchFn as unknown as typeof fetch,
      now: new Date("2026-12-25T06:00:00.000Z"),
    });
    expect(sentTexts(fetchFn)[0]).toContain("Alisher Karimov");
  });
});

describe("parseDoctorCommandWithGemini", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("sends inline ogg audio and clinic clock context without logging secrets", async () => {
    const fetchMock = vi.fn(async (_input: string, _init?: RequestInit) =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      language: "uz",
                      transcript: "ertaga bo'sh vaqtlar",
                      intent: "free_slots",
                      missing: [],
                      args: { date: "2026-12-26" },
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const parsed = await parseDoctorCommandWithGemini({
      audio: { bytes: new Uint8Array([9, 8, 7]), mimeType: "audio/ogg" },
      clinic: {
        clinicName: "Nur Dental",
        now: new Date("2026-12-25T06:00:00.000Z"),
        services: [{ id: SERVICE_ID, name: "Plomba", durationMinutes: 30 }],
      },
      fetchFn: fetchMock as unknown as typeof fetch,
      apiKey: "gemini-secret-key",
      model: "gemini-test",
    });
    expect(parsed.intent).toBe("free_slots");
    expect(parsed.args.date).toBe("2026-12-26");
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    const body = JSON.parse(String(init?.body));
    expect(body.contents[0].parts[1].inlineData.mimeType).toBe("audio/ogg");
    expect(body.systemInstruction.parts[0].text).toContain("Asia/Tashkent");
    expect(body.systemInstruction.parts[0].text).toContain("Plomba");
    expect(JSON.stringify(body)).not.toContain("gemini-secret-key");
  });
});

describe("voice checkout and debt commands", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("asks to confirm visit checkout, then saves payment on tasdiqlash", async () => {
    const prisma = createClinicPrisma();
    const fetchFn = telegramFetch();
    const pendingStore = new MemoryDoctorPendingStore();
    await handleDoctorBotUpdate({
      prisma,
      update: {
        update_id: 80,
        message: {
          message_id: 40,
          text: "Alisher aka tugadi, 450 ming to'ladi, 150 ming qarz qoldi, 36-tishga plomba qo'ydim",
          chat: { id: CHAT_ID },
          from: { id: TELEGRAM_USER_ID },
        },
      },
      token: BOT_TOKEN,
      fetchFn: fetchFn as unknown as typeof fetch,
      pendingStore,
      parseCommand: async () => ({
        language: "uz",
        transcript:
          "Alisher aka tugadi, 450 ming to'ladi, 150 ming qarz qoldi, 36-tishga plomba qo'ydim",
        intent: "complete_visit",
        missing: [],
        args: {
          patientName: "Alisher",
          paidAmountUzs: 450000,
          debtAmountUzs: 150000,
          clinicalNote: "36-tishga plomba qo'ydim",
        },
      }),
    });
    const confirm = sentPayloads(fetchFn)[0];
    expect(confirm?.text).toContain("Alisher Karimov");
    expect(confirm?.text).toContain("450 000 so'm");
    expect(confirm?.text).toContain("150 000 so'm");
    expect(JSON.stringify(confirm?.reply_markup)).toContain("Tasdiqlash");

    const markup = JSON.stringify(confirm?.reply_markup ?? {});
    const pendingId = /v1:pend:([A-Za-z0-9_-]+):ok/.exec(markup)?.[1] ?? "";
    const stored = await pendingStore.get(CLINIC_ID, pendingId);
    expect(stored?.payload.completeVisit?.paidAmountUzs).toBe(450000);

    fetchFn.mockClear();
    await handleDoctorBotUpdate({
      prisma,
      update: {
        update_id: 81,
        callback_query: {
          id: "cb-checkout",
          data: `v1:pend:${stored!.id}:ok`,
          from: { id: TELEGRAM_USER_ID },
          message: {
            message_id: 40,
            text: confirm?.text,
            chat: { id: CHAT_ID },
          },
        },
      },
      token: BOT_TOKEN,
      fetchFn: fetchFn as unknown as typeof fetch,
      pendingStore,
    });
    expect(prisma.__appointments[0]?.status).toBe("completed");
    expect(prisma.__appointments[0]?.paidAmountUzs).toBe(450000);
    expect(prisma.__appointments[0]?.debtAmountUzs).toBe(150000);
  });

  it("keeps an incomplete command and resolves the patient from a later phone answer", async () => {
    const prisma = createClinicPrisma();
    const fetchFn = telegramFetch();
    const pendingStore = new MemoryDoctorPendingStore();
    const parseCommand = vi.fn(async (input: DoctorCommandParseInput) => {
      if (!input.continuation) {
        return {
          language: "uz" as const,
          transcript: "Qabul yakunlandi, 400 ming to'lov, qarz yo'q va plomba",
          intent: "complete_visit" as const,
          missing: ["patientName"],
          args: { paidAmountUzs: 400000, debtAmountUzs: 0, clinicalNote: "Plomba" },
        };
      }

      expect(input.continuation.args).toEqual({});
      if (input.continuation.reason === "missing_fields") {
        expect(input.continuation.intent).toBe("complete_visit");
        return {
          language: "uz" as const,
          transcript: "Bemorning ismi Masudbek",
          intent: "upsert_patient" as const,
          missing: [],
          args: { patientName: "Masudbek" },
        };
      }
      expect(input.continuation.reason).toBe("appointment_not_found");
      return {
        language: "uz" as const,
        transcript: "Telefon raqami 90 123 45 67",
        intent: "patient_search" as const,
        missing: [],
        args: { phone: "90 123 45 67" },
      };
    });

    await handleDoctorBotUpdate({
      prisma,
      update: {
        update_id: 84,
        message: {
          message_id: 44,
          text: "Qabul yakunlandi, 400 ming to'lov, qarz yo'q va plomba",
          chat: { id: CHAT_ID },
          from: { id: TELEGRAM_USER_ID },
        },
      },
      token: BOT_TOKEN,
      fetchFn: fetchFn as unknown as typeof fetch,
      pendingStore,
      parseCommand,
      now: new Date("2026-12-25T06:00:00.000Z"),
    });
    expect(sentTexts(fetchFn)[0]).toContain("bemor ismi");

    fetchFn.mockClear();
    await handleDoctorBotUpdate({
      prisma,
      update: {
        update_id: 85,
        message: {
          message_id: 45,
          text: "Bemorning ismi Masudbek",
          chat: { id: CHAT_ID },
          from: { id: TELEGRAM_USER_ID },
        },
      },
      token: BOT_TOKEN,
      fetchFn: fetchFn as unknown as typeof fetch,
      pendingStore,
      parseCommand,
      now: new Date("2026-12-25T06:01:00.000Z"),
    });

    expect(sentTexts(fetchFn)[0]).toContain("topolmadim");
    fetchFn.mockClear();
    await handleDoctorBotUpdate({
      prisma,
      update: {
        update_id: 86,
        message: {
          message_id: 46,
          text: "Telefon raqami 90 123 45 67",
          chat: { id: CHAT_ID },
          from: { id: TELEGRAM_USER_ID },
        },
      },
      token: BOT_TOKEN,
      fetchFn: fetchFn as unknown as typeof fetch,
      pendingStore,
      parseCommand,
      now: new Date("2026-12-25T06:02:00.000Z"),
    });

    expect(parseCommand).toHaveBeenCalledTimes(3);
    expect(sentTexts(fetchFn)[0]).toContain("Alisher Karimov");
    expect(sentTexts(fetchFn)[0]).toContain("400 000 so'm");
    expect(sentPayloads(fetchFn)[0]?.reply_markup).toBeDefined();
  });

  it("asks for payment and debt instead of treating a service price as collected cash", async () => {
    const fetchFn = telegramFetch();
    await handleDoctorBotUpdate({
      prisma: createClinicPrisma(),
      update: {
        update_id: 87,
        message: {
          message_id: 47,
          text: "Qabulda 400 000 so'mlik plomba qildim",
          chat: { id: CHAT_ID },
          from: { id: TELEGRAM_USER_ID },
        },
      },
      token: BOT_TOKEN,
      fetchFn: fetchFn as unknown as typeof fetch,
      pendingStore: new MemoryDoctorPendingStore(),
      parseCommand: async () => ({
        language: "uz",
        transcript: "Qabulda 400 000 so'mlik plomba qildim",
        intent: "complete_visit",
        missing: [],
        args: {
          patientName: "Alisher Karimov",
          paidAmountUzs: 400000,
          debtAmountUzs: 0,
          clinicalNote: "Plomba",
        },
      }),
      now: new Date("2026-12-25T06:00:00.000Z"),
    });

    expect(sentTexts(fetchFn)[0]).toContain("to'langan summa");
    expect(sentTexts(fetchFn)[0]).toContain("qarz");
    expect(JSON.stringify(sentPayloads(fetchFn)[0]?.reply_markup ?? {})).not.toContain("Tasdiqlash");
  });

  it("asks for a full name when a shared family phone matches multiple patients", async () => {
    const fetchFn = telegramFetch();
    const appointment = {
      id: APPT_ID,
      clinicId: CLINIC_ID,
      patientId: PATIENT_ID,
      serviceId: SERVICE_ID,
      startsAt: new Date("2026-12-25T05:00:00.000Z"),
      endsAt: new Date("2026-12-25T05:30:00.000Z"),
      bufferMinutes: 5,
      status: "confirmed" as const,
      paidAmountUzs: 0,
      debtAmountUzs: 0,
      clinicalNote: null,
      patient: { fullName: "Alisher Karimov", phoneE164: "+998901234567" },
      service: { name: "Plomba", durationMinutes: 30 },
    };
    await handleDoctorBotUpdate({
      prisma: createClinicPrisma({
        appointments: [
          appointment,
          {
            ...appointment,
            id: "appt02family",
            patientId: "pat02family",
            patient: { fullName: "Family Member", phoneE164: "+998901234567" },
          },
        ],
      }),
      update: {
        update_id: 88,
        message: {
          message_id: 48,
          text: "Telefon 90 123 45 67, 400 ming to'ladi, qarz yo'q",
          chat: { id: CHAT_ID },
          from: { id: TELEGRAM_USER_ID },
        },
      },
      token: BOT_TOKEN,
      fetchFn: fetchFn as unknown as typeof fetch,
      pendingStore: new MemoryDoctorPendingStore(),
      parseCommand: async () => ({
        language: "uz",
        transcript: "Telefon 90 123 45 67, 400 ming to'ladi, qarz yo'q",
        intent: "complete_visit",
        missing: [],
        args: {
          phone: "90 123 45 67",
          paidAmountUzs: 400000,
          debtAmountUzs: 0,
        },
      }),
      now: new Date("2026-12-25T06:00:00.000Z"),
    });

    expect(sentTexts(fetchFn)[0]).toContain("bir nechta bemorga");
    expect(sentTexts(fetchFn)[0]).toContain("To'liq ism");
    expect(JSON.stringify(sentPayloads(fetchFn)[0]?.reply_markup ?? {})).not.toContain("Tasdiqlash");
  });

  it("replies immediately with cashbox and debtors without confirmation", async () => {
    const prisma = createClinicPrisma({
      appointments: [
        {
          id: APPT_ID,
          clinicId: CLINIC_ID,
          patientId: PATIENT_ID,
          serviceId: SERVICE_ID,
          startsAt: new Date("2026-12-25T05:00:00.000Z"),
          endsAt: new Date("2026-12-25T05:30:00.000Z"),
          bufferMinutes: 5,
          status: "completed",
          paidAmountUzs: 450000,
          debtAmountUzs: 150000,
          clinicalNote: null,
          patient: { fullName: "Alisher Karimov", phoneE164: "+998901234567" },
          service: { name: "Plomba", durationMinutes: 30 },
        },
      ],
    });
    const fetchFn = telegramFetch();
    await handleDoctorBotUpdate({
      prisma,
      update: {
        update_id: 82,
        message: {
          message_id: 41,
          text: "Bugungi kassa qancha?",
          chat: { id: CHAT_ID },
          from: { id: TELEGRAM_USER_ID },
        },
      },
      token: BOT_TOKEN,
      fetchFn: fetchFn as unknown as typeof fetch,
      pendingStore: new MemoryDoctorPendingStore(),
      now: new Date("2026-12-25T06:00:00.000Z"),
      parseCommand: async () => ({
        language: "uz",
        transcript: "Bugungi kassa qancha?",
        intent: "revenue_report",
        missing: [],
        args: { period: "today" },
      }),
    });
    expect(sentTexts(fetchFn)[0]).toContain("Kassa");
    expect(sentTexts(fetchFn)[0]).toContain("450 000 so'm");
    expect(JSON.stringify(sentPayloads(fetchFn)[0]?.reply_markup ?? {})).not.toContain("Tasdiqlash");

    fetchFn.mockClear();
    await handleDoctorBotUpdate({
      prisma,
      update: {
        update_id: 83,
        message: {
          message_id: 42,
          text: "Qarzdorlar ro'yxati",
          chat: { id: CHAT_ID },
          from: { id: TELEGRAM_USER_ID },
        },
      },
      token: BOT_TOKEN,
      fetchFn: fetchFn as unknown as typeof fetch,
      pendingStore: new MemoryDoctorPendingStore(),
      parseCommand: async () => ({
        language: "uz",
        transcript: "Qarzdorlar ro'yxati",
        intent: "debtors_list",
        missing: [],
        args: {},
      }),
    });
    expect(sentTexts(fetchFn)[0]).toContain("Qarzdorlar");
    expect(sentTexts(fetchFn)[0]).toContain("Alisher Karimov");
  });
});

describe("phone normalization for doctor commands", () => {
  it("normalizes spaced Uzbek mobiles", () => {
    expect(normalizeAiBookingPhone("90 123 45 67")).toEqual({ ok: true, phone: "+998901234567" });
  });
});
