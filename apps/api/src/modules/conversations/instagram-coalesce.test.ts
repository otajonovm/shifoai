import { describe, expect, it, vi } from "vitest";
import type { LlmCompletion, LlmCompletionRequest } from "@shifoai/ai";
import type { AiService } from "../ai/ai.service.js";
import type { AppointmentsService } from "../appointments/appointments.service.js";
import type { ChannelsService } from "../channels/channels.service.js";
import type { InstagramChannelService } from "../channels/instagram.service.js";
import type { NotificationsService } from "../notifications/notifications.service.js";
import { ConversationsService } from "./conversations.service.js";

type StoredMessage = {
  senderType: string;
  body: string | null;
  externalMessageId?: string | null;
  metadata?: unknown;
};

function createHarness(options: {
  complete: (request: LlmCompletionRequest, callIndex: number) => Promise<LlmCompletion> | LlmCompletion;
}) {
  const created: StoredMessage[] = [];
  const persistedAi: string[] = [];
  const sent: string[] = [];
  const patientsCreated: Array<{ phoneE164?: string | null; fullName?: string }> = [];
  let familyPhonePatients: Array<{ id: string; fullName: string; phoneE164: string }> = [];
  let completeCalls = 0;

  const clinic = {
    id: "clinic01nur",
    name: "Nur Dental",
    doctorName: "Dr. Aziz",
    address: "Toshkent",
    timezone: "Asia/Tashkent",
    aiEnabled: true,
    dailyAiRunLimit: 500,
    status: "active",
    dailyAiUsdLimit: 5,
    monthlyAiUsdLimit: 50,
    dailyAiTokenLimit: 500000,
  };

  const tx = {
    $executeRaw: async () => 0,
    message: {
      findFirst: async ({
        where,
      }: {
        where?: { externalMessageId?: string };
      }) => {
        if (!where?.externalMessageId) return null;
        return (
          created.find((row) => row.externalMessageId === where.externalMessageId) ?? null
        );
      },
      findMany: async ({
        where,
      }: {
        where?: { externalMessageId?: { in?: string[] } };
      }) => {
        const ids = where?.externalMessageId?.in;
        if (ids) {
          return created
            .filter((row) => row.externalMessageId && ids.includes(row.externalMessageId))
            .map((row) => ({
              conversationId: "conv_ig",
              externalMessageId: row.externalMessageId,
            }));
        }
        return [...created];
      },
      create: async ({
        data,
      }: {
        data: {
          body: string | null;
          senderType?: string;
          externalMessageId?: string | null;
          metadata?: unknown;
        };
      }) => {
        const row = {
          senderType: data.senderType ?? "patient",
          body: data.body,
          externalMessageId: data.externalMessageId ?? null,
          metadata: data.metadata,
        };
        created.push(row);
        if (row.senderType === "ai") persistedAi.push(row.body ?? "");
        return { id: "msg_ig", ...data };
      },
      update: async () => ({}),
    },
    patient: {
      findFirst: async () => null,
      findMany: async () => familyPhonePatients,
      create: async ({
        data,
      }: {
        data: { phoneE164?: string | null; fullName?: string };
      }) => {
        patientsCreated.push(data);
        return { id: "pat_ig", ...data };
      },
    },
    conversation: {
      findFirst: async () => ({
        id: "conv_ig",
        clinicId: "clinic01nur",
        patient: { fullName: "Instagram bemor", phoneE164: null },
        patientId: "pat_ig",
        channel: "instagram",
        externalUserName: "Instagram bemor",
        externalChatId: "patient_1",
        status: "ai_active",
        lastPatientMessageAt: new Date(),
        handoffReason: null,
        handoffAt: null,
      }),
      create: async () => ({
        id: "conv_ig",
        clinicId: "clinic01nur",
        patientId: "pat_ig",
        status: "ai_active",
      }),
      update: async () => ({}),
    },
    clinic: {
      findFirst: async () => clinic,
      findFirstOrThrow: async () => clinic,
    },
    clinicStyleProfile: {
      findUnique: async () => null,
    },
    service: {
      findMany: async () => [
        { id: "svc_plomba", name: "Plomba", durationMinutes: 45, priceUzs: 250000 },
      ],
    },
    workingHours: {
      findMany: async () => [
        {
          weekday: 2,
          isOpen: true,
          startTime: "09:00",
          endTime: "18:00",
          breaks: [],
        },
      ],
    },
    aiRun: {
      count: async () => 0,
      aggregate: async () => ({
        _sum: { estimatedCostUsd: 0, totalTokens: 0 },
        _count: { _all: 0 },
      }),
      create: async ({ data }: { data: Record<string, unknown> }) => data,
    },
  };

  const prisma = {
    $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
  };

  const complete = vi.fn(async (request: LlmCompletionRequest) => {
    const result = await options.complete(request, completeCalls);
    completeCalls += 1;
    return result;
  });

  const appointments = {
    slots: vi.fn(async () => ({
      date: "2026-12-23",
      serviceId: "svc_plomba",
      durationMinutes: 45,
      bufferMinutes: 5,
      slots: [],
    })),
    create: vi.fn(async () => {
      throw new Error("appointment should not be created");
    }),
  };

  const instagram = {
    allowsAutomation: async () => true,
    sendText: async (_clinicId: string, _chatId: string, text: string) => {
      sent.push(text);
      return { externalMessageId: "mid_out" };
    },
  };

  const service = new ConversationsService(
    prisma as never,
    { llm: { complete, provider: "fake", model: "fake" } } as unknown as AiService,
    appointments as unknown as AppointmentsService,
    { enqueueDoctorAlert: vi.fn(async () => undefined) } as unknown as NotificationsService,
    {} as ChannelsService,
    undefined,
    instagram as unknown as InstagramChannelService,
  );

  return {
    service,
    complete,
    created,
    persistedAi,
    sent,
    patientsCreated,
    appointments,
    setFamilyPhonePatients: (rows: Array<{ id: string; fullName: string; phoneE164: string }>) => {
      familyPhonePatients = rows;
    },
  };
}

describe("Instagram coalesced inbound + booking phone", () => {
  it("stores every coalesced mid and sends one AI reply for the combined turn", async () => {
    const harness = createHarness({
      complete: () => ({
        text: "Havola va salom — qaysi xizmat kerak?",
        inputTokens: 10,
        outputTokens: 8,
        toolCalls: [],
      }),
    });

    await harness.service.handleInstagramInboundMessage("clinic01nur", {
      senderId: "patient_1",
      messageId: "mid_salom",
      text: "Send me the link\nsalom",
      displayName: "bemor_1",
      messages: [
        { messageId: "mid_link", text: "Send me the link" },
        { messageId: "mid_salom", text: "salom" },
      ],
    });

    expect(harness.created.filter((row) => row.senderType === "patient").map((row) => row.body)).toEqual(
      ["Send me the link", "salom"],
    );
    expect(harness.created.map((row) => row.externalMessageId).filter(Boolean)).toEqual([
      "mid_link",
      "mid_salom",
    ]);
    expect(harness.complete).toHaveBeenCalledTimes(1);
    expect(harness.persistedAi).toHaveLength(1);
    expect(harness.sent).toEqual(["Havola va salom — qaysi xizmat kerak?"]);

    const first = harness.complete.mock.calls[0]?.[0] as LlmCompletionRequest;
    const userText = (first.contents ?? [])
      .filter((turn) => turn.role === "user")
      .flatMap((turn) => turn.parts.map((part) => part.text ?? ""))
      .join("\n");
    expect(userText).toContain("Send me the link");
    expect(userText).toContain("salom");
  });

  it("strips Markdown from outbound Instagram AI replies", async () => {
    const harness = createHarness({
      complete: () => ({
        text: "*Konsultatsiya* 150 000 so'm.",
        inputTokens: 6,
        outputTokens: 6,
        toolCalls: [],
      }),
    });

    await harness.service.handleInstagramInboundMessage("clinic01nur", {
      senderId: "patient_1",
      messageId: "mid_price",
      text: "Konsultatsiya narxi?",
    });

    expect(harness.sent).toEqual(["Konsultatsiya 150 000 so'm."]);
    expect(harness.persistedAi[0]).toBe("Konsultatsiya 150 000 so'm.");
  });

  it("does not save a malformed AI-captured phone and returns a tool error", async () => {
    const toolErrors: string[] = [];
    const harness = createHarness({
      complete: (request, index) => {
        if (index === 0) {
          return {
            text: "",
            inputTokens: 8,
            outputTokens: 4,
            toolCalls: [
              {
                name: "book_appointment",
                arguments: {
                  patientName: "Ali",
                  phone: "3773723773",
                  serviceId: "svc_plomba",
                  startsAt: "2026-12-24T05:00:00.000Z",
                },
              },
            ],
            modelContent: {
              role: "model",
              parts: [
                {
                  functionCall: {
                    name: "book_appointment",
                    args: {
                      patientName: "Ali",
                      phone: "3773723773",
                      serviceId: "svc_plomba",
                      startsAt: "2026-12-24T05:00:00.000Z",
                    },
                  },
                },
              ],
            },
          };
        }
        const toolTurn = request.contents?.find((turn) =>
          turn.parts.some((part) => part.functionResponse?.name === "book_appointment"),
        );
        const response = toolTurn?.parts.find((part) => part.functionResponse)?.functionResponse
          ?.response as { error?: string } | undefined;
        if (response?.error) toolErrors.push(response.error);
        return {
          text: "Telefon raqamingizni qayta tekshirib yuboring, masalan +998 90 123 45 67.",
          inputTokens: 10,
          outputTokens: 12,
          toolCalls: [],
        };
      },
    });

    await harness.service.handleInstagramInboundMessage("clinic01nur", {
      senderId: "patient_1",
      messageId: "mid_phone",
      text: "Mening raqamim 3773723773",
    });

    expect(harness.patientsCreated.some((row) => row.phoneE164 === "3773723773")).toBe(false);
    expect(harness.patientsCreated.some((row) => row.phoneE164 === "+3773723773")).toBe(false);
    expect(harness.appointments.create).not.toHaveBeenCalled();
    expect(toolErrors[0]).toMatch(/double-check/i);
    expect(harness.sent[0]).toContain("+998 90 123 45 67");
  });

  it("does not book when a shared family phone matches more than one name", async () => {
    const toolErrors: string[] = [];
    const harness = createHarness({
      complete: (request, index) => {
        if (index === 0) {
          return {
            text: "",
            inputTokens: 8,
            outputTokens: 4,
            toolCalls: [
              {
                name: "book_appointment",
                arguments: {
                  patientName: "Karimov",
                  phone: "+998901234567",
                  serviceId: "svc_plomba",
                  startsAt: "2026-12-24T05:00:00.000Z",
                },
              },
            ],
            modelContent: {
              role: "model",
              parts: [
                {
                  functionCall: {
                    name: "book_appointment",
                    args: {
                      patientName: "Karimov",
                      phone: "+998901234567",
                      serviceId: "svc_plomba",
                      startsAt: "2026-12-24T05:00:00.000Z",
                    },
                  },
                },
              ],
            },
          };
        }
        const toolTurn = request.contents?.find((turn) =>
          turn.parts.some((part) => part.functionResponse?.name === "book_appointment"),
        );
        const response = toolTurn?.parts.find((part) => part.functionResponse)?.functionResponse
          ?.response as { error?: string } | undefined;
        if (response?.error) toolErrors.push(response.error);
        return {
          text: "Iltimos, bemorning to'liq ismini yozing.",
          inputTokens: 10,
          outputTokens: 12,
          toolCalls: [],
        };
      },
    });
    harness.setFamilyPhonePatients([
      { id: "pat_a", fullName: "Aziza Karimova", phoneE164: "+998901234567" },
      { id: "pat_b", fullName: "Jasur Karimov", phoneE164: "+998901234567" },
    ]);

    await harness.service.handleInstagramInboundMessage("clinic01nur", {
      senderId: "patient_1",
      messageId: "mid_family",
      text: "Karimovni yozib qo'ying, raqam +998901234567",
    });

    expect(harness.patientsCreated.some((row) => row.phoneE164 === "+998901234567")).toBe(false);
    expect(harness.appointments.create).not.toHaveBeenCalled();
    expect(toolErrors[0]).toMatch(/full name/i);
  });
});
