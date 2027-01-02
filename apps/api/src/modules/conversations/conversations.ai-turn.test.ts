import { describe, expect, it, vi } from "vitest";
import type { LlmCompletion, LlmCompletionRequest } from "@shifoai/ai";
import type { AiService } from "../ai/ai.service.js";
import type { AppointmentsService } from "../appointments/appointments.service.js";
import type { ChannelsService } from "../channels/channels.service.js";
import type { NotificationsService } from "../notifications/notifications.service.js";
import { ConversationsService } from "./conversations.service.js";

type StoredMessage = {
  senderType: string;
  body: string | null;
  metadata?: unknown;
};

function createHarness(options: {
  complete: (request: LlmCompletionRequest, callIndex: number) => Promise<LlmCompletion> | LlmCompletion;
  history?: StoredMessage[];
}) {
  const persisted: Array<{ body: string; metadata: unknown }> = [];
  const conversationUpdates: Array<Record<string, unknown>> = [];
  const aiRuns: Array<Record<string, unknown>> = [];
  const history = options.history ?? [];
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
      findFirst: async () => null,
      findMany: async () => history,
      create: async ({ data }: { data: { body: string | null; senderType?: string; metadata?: unknown } }) => {
        if (data.senderType === "ai" || data.senderType === undefined) {
          persisted.push({ body: data.body ?? "", metadata: data.metadata ?? {} });
        }
        history.push({
          senderType: data.senderType ?? "patient",
          body: data.body,
          metadata: data.metadata,
        });
        return { id: "msg_ai", ...data };
      },
      update: async () => ({}),
    },
    conversation: {
      findFirst: async () => ({
        id: "conv_1",
        clinicId: "clinic01nur",
        patient: { fullName: "Dilnoza Karimova", phoneE164: "+998901112233" },
        patientId: "pat01",
        channel: "telegram_business",
        externalUserName: "Dilnoza Karimova",
        externalChatId: "tg_1",
        externalBusinessConnectionId: "bc_1",
        status: "ai_active",
        lastPatientMessageAt: new Date(),
      }),
      update: async ({ data }: { data: Record<string, unknown> }) => {
        conversationUpdates.push(data);
        return data;
      },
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
        {
          id: "svc_plomba",
          name: "Plomba",
          durationMinutes: 45,
          priceUzs: 250000,
        },
        {
          id: "svc_implant",
          name: "Implant konsultatsiya",
          durationMinutes: 30,
          priceUzs: 150000,
        },
      ],
    },
    workingHours: {
      findMany: async () => [
        {
          weekday: 2,
          isOpen: true,
          startTime: "09:00",
          endTime: "18:00",
          breaks: [{ start: "13:00", end: "14:00" }],
        },
      ],
    },
    aiRun: {
      count: async () => 0,
      aggregate: async () => ({
        _sum: { estimatedCostUsd: 0, totalTokens: 0 },
        _count: { _all: 0 },
      }),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        aiRuns.push(data);
        return data;
      },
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
      date: "2026-12-22",
      serviceId: "svc_plomba",
      durationMinutes: 45,
      bufferMinutes: 5,
      slots: [{ startAt: "2026-12-22T11:00:00.000Z", endAt: "2026-12-22T11:45:00.000Z" }],
    })),
  };

  const notifications = {
    enqueueDoctorAlert: vi.fn(async () => undefined),
  };

  const channels = {
    applyTelegramWebhook: async () => undefined,
    resolveClinicIdByBusinessConnection: async () => "clinic01nur",
    resolveBusinessOwnerTelegramId: async () => "900",
    allowsAutomation: async () => true,
  };

  const service = new ConversationsService(
    prisma as never,
    { llm: { complete, provider: "fake", model: "fake" } } as unknown as AiService,
    appointments as unknown as AppointmentsService,
    notifications as unknown as NotificationsService,
    channels as unknown as ChannelsService,
  );

  return { service, complete, persisted, conversationUpdates, aiRuns, appointments, notifications };
}

async function ingest(service: ConversationsService, text: string, messageId: number): Promise<void> {
  await service.handleTelegramWebhook({
    business_message: {
      message_id: messageId,
      text,
      from: { id: 5, first_name: "Dilnoza" },
      chat: { id: 5 },
      business_connection_id: "bc_1",
    },
  });
}

describe("conversation AI turn", () => {
  it("runs a multi-round tool loop and never sends the developer fallback to the patient", async () => {
    const harness = createHarness({
      complete: (_request, index) => {
        if (index === 0) {
          return {
            text: "Tool chaqiruvi bajarilmoqda.",
            inputTokens: 12,
            outputTokens: 4,
            toolCalls: [{ name: "get_clinic_services", arguments: {} }],
            modelContent: {
              role: "model",
              parts: [
                {
                  functionCall: { name: "get_clinic_services", args: {} },
                  thoughtSignature: "sig-live",
                },
              ],
            },
          };
        }
        if (index === 1) {
          return {
            text: "",
            inputTokens: 14,
            outputTokens: 5,
            toolCalls: [
              {
                name: "check_available_slots",
                arguments: { date: "2026-12-22", serviceId: "svc_plomba" },
              },
            ],
            modelContent: {
              role: "model",
              parts: [
                {
                  functionCall: {
                    name: "check_available_slots",
                    args: { date: "2026-12-22", serviceId: "svc_plomba" },
                  },
                  thoughtSignature: "sig-slots",
                },
              ],
            },
          };
        }
        return {
          text: "Plomba 45 daqiqa, 250 000 so'm. Bugun 16:00 bo'sh — yozib qo'yaymi?",
          inputTokens: 18,
          outputTokens: 20,
          toolCalls: [],
        };
      },
    });

    await ingest(harness.service, "Tishimni plomba qilmoqchiman, Dilnoza Karimova +998901112233", 21);

    const aiReply = harness.persisted.find((row) => row.body.includes("Plomba 45 daqiqa"));
    expect(aiReply?.body).toBe(
      "Plomba 45 daqiqa, 250 000 so'm. Bugun 16:00 bo'sh — yozib qo'yaymi?",
    );
    expect(aiReply?.body).not.toContain("Tool chaqiruvi bajarilmoqda");
    expect(aiReply?.body).not.toContain("• Plomba");
    expect(harness.complete).toHaveBeenCalledTimes(3);

    const first = harness.complete.mock.calls[0]?.[0] as LlmCompletionRequest;
    expect(first.messages[0]?.content).toContain("Nur Dental");
    expect(first.messages[0]?.content).toContain("id=svc_plomba");
    expect(first.messages[0]?.content).toMatch(/Hozir: \d{4}-\d{2}-\d{2}/);
    expect(first.messages[0]?.content).toContain("Asia/Tashkent");
    const firstUser = first.contents?.find((turn) => turn.role === "user")?.parts[0]?.text ?? "";
    expect(firstUser).toContain("[PATIENT_NAME]");
    expect(firstUser).toContain("[PHONE_1]");
    expect(firstUser).not.toContain("+998901112233");

    const second = harness.complete.mock.calls[1]?.[0] as LlmCompletionRequest;
    expect(second.contents?.[1]?.parts[0]).toMatchObject({ thoughtSignature: "sig-live" });
    expect(second.contents?.[2]?.parts[0]).toMatchObject({
      functionResponse: { name: "get_clinic_services" },
    });

    expect(harness.aiRuns[0]?.promptTokens).toBe(44);
    expect(harness.aiRuns[0]?.completionTokens).toBe(29);
    expect(harness.appointments.slots).toHaveBeenCalledOnce();
  });

  it("keeps emergency 103 handling and does not call the model", async () => {
    const harness = createHarness({
      complete: () => {
        throw new Error("model should not run");
      },
    });

    await ingest(harness.service, "Yuzim qattiq shishib, nafas olish qiyin", 22);

    expect(harness.complete).not.toHaveBeenCalled();
    expect(harness.persisted[0]?.body).toMatch(/103/);
    expect(harness.conversationUpdates.some((row) => row.status === "handed_off")).toBe(true);
    expect(harness.notifications.enqueueDoctorAlert).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: "EMERGENCY_103" }),
    );
  });

  it("hands off to the doctor when the model calls handoff_to_doctor", async () => {
    const harness = createHarness({
      complete: (_request, index) => {
        if (index === 0) {
          return {
            text: "",
            inputTokens: 8,
            outputTokens: 3,
            toolCalls: [
              { name: "handoff_to_doctor", arguments: { reason: "Klinik savol" } },
            ],
            modelContent: {
              role: "model",
              parts: [
                {
                  functionCall: {
                    name: "handoff_to_doctor",
                    args: { reason: "Klinik savol" },
                  },
                },
              ],
            },
          };
        }
        return {
          text: "Bu savolni shifokorga uzatdim. U tez orada javob beradi.",
          inputTokens: 9,
          outputTokens: 10,
          toolCalls: [],
        };
      },
    });

    await ingest(harness.service, "Qaysi antibiotik ichay?", 23);

    expect(harness.persisted[0]?.body).toContain("shifokorga uzatdim");
    expect(harness.conversationUpdates.some((row) => row.handoffReason === "Klinik savol")).toBe(
      true,
    );
    expect(harness.notifications.enqueueDoctorAlert).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: "HANDOFF_REQUESTED" }),
    );
  });
});
