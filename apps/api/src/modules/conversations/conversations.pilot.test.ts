import { BadRequestException, Logger } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import type { LlmCompletion, LlmCompletionRequest } from "@shifoai/ai";
import type { AiService } from "../ai/ai.service.js";
import type { AppointmentsService } from "../appointments/appointments.service.js";
import type { ChannelsService } from "../channels/channels.service.js";
import type { InstagramChannelService } from "../channels/instagram.service.js";
import type { NotificationsService } from "../notifications/notifications.service.js";
import { ConversationsService } from "./conversations.service.js";

function bookTurn(startsAt: string): LlmCompletion {
  return {
    text: "",
    inputTokens: 8,
    outputTokens: 4,
    toolCalls: [
      {
        name: "book_appointment",
        arguments: {
          patientName: "Dilnoza Karimova",
          phone: "+998901112233",
          serviceId: "svc_plomba",
          startsAt,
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
              patientName: "Dilnoza Karimova",
              phone: "+998901112233",
              serviceId: "svc_plomba",
              startsAt,
            },
          },
        },
      ],
    },
  };
}

function cancelTurn(appointmentId: string): LlmCompletion {
  return {
    text: "",
    inputTokens: 6,
    outputTokens: 3,
    toolCalls: [{ name: "cancel_appointment", arguments: { appointmentId, reason: "bemor so'radi" } }],
    modelContent: {
      role: "model",
      parts: [
        {
          functionCall: {
            name: "cancel_appointment",
            args: { appointmentId, reason: "bemor so'radi" },
          },
        },
      ],
    },
  };
}

function createHarness(options: {
  channel: "instagram" | "telegram_business";
  complete: (request: LlmCompletionRequest, callIndex: number) => LlmCompletion;
  createImpl?: (...args: unknown[]) => Promise<unknown>;
  updateStatusImpl?: (...args: unknown[]) => Promise<unknown>;
  sendFails?: boolean;
}) {
  const updates: Array<Record<string, unknown>> = [];
  const toolErrors: string[] = [];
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
  const conversation = {
    id: "conv_1",
    clinicId: "clinic01nur",
    patient: { fullName: "Dilnoza Karimova", phoneE164: "+998901112233" },
    patientId: "pat01",
    channel: options.channel,
    externalUserName: "Dilnoza Karimova",
    externalChatId: "chat_1",
    externalBusinessConnectionId: "bc_1",
    status: "ai_active",
    lastPatientMessageAt: new Date(),
    handoffReason: null,
    handoffAt: null,
  };
  const tx = {
    $executeRaw: async () => 0,
    message: {
      findFirst: async () => null,
      findMany: async () => [],
      create: async ({ data }: { data: Record<string, unknown> }) => ({ id: "msg_1", ...data }),
      update: async ({ data }: { data: Record<string, unknown> }) => {
        updates.push(data);
        return data;
      },
    },
    patient: {
      findFirst: async () => ({
        id: "pat01",
        fullName: "Dilnoza Karimova",
        phoneE164: "+998901112233",
      }),
      findMany: async () => [
        { id: "pat01", fullName: "Dilnoza Karimova", phoneE164: "+998901112233" },
      ],
      create: async ({ data }: { data: Record<string, unknown> }) => ({ id: "pat01", ...data }),
    },
    conversation: {
      findFirst: async () => conversation,
      create: async () => conversation,
      update: async () => conversation,
    },
    clinic: {
      findFirst: async () => clinic,
      findFirstOrThrow: async () => clinic,
    },
    clinicStyleProfile: { findUnique: async () => null },
    service: {
      findMany: async () => [
        { id: "svc_plomba", name: "Plomba", durationMinutes: 45, priceUzs: 250000 },
      ],
    },
    workingHours: { findMany: async () => [] },
    aiRun: {
      count: async () => 0,
      aggregate: async () => ({
        _sum: { estimatedCostUsd: 0, totalTokens: 0 },
        _count: { _all: 0 },
      }),
      create: async ({ data }: { data: unknown }) => data,
    },
  };
  const prisma = {
    $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
  };
  const complete = vi.fn(async (request: LlmCompletionRequest) => {
    const toolTurn = request.contents?.find((turn) =>
      turn.parts.some((part) => part.functionResponse),
    );
    const response = toolTurn?.parts.find((part) => part.functionResponse)?.functionResponse
      ?.response as { error?: string } | undefined;
    if (response?.error) toolErrors.push(response.error);
    const result = options.complete(request, completeCalls);
    completeCalls += 1;
    return result;
  });
  const appointments = {
    slots: vi.fn(async () => ({
      date: "2026-12-31",
      serviceId: "svc_plomba",
      durationMinutes: 45,
      bufferMinutes: 5,
      slots: [{ startAt: "2026-12-31T05:00:00.000Z", endAt: "2026-12-31T05:45:00.000Z" }],
    })),
    create: vi.fn(
      options.createImpl ??
        (async () => ({
          id: "appt_1",
          startAt: "2026-12-31T05:00:00.000Z",
          serviceName: "Plomba",
        })),
    ),
    updateStatus: vi.fn(options.updateStatusImpl ?? (async () => ({ id: "appt_1" }))),
  };
  const instagram = {
    allowsAutomation: async () => true,
    sendText: async () => {
      if (options.sendFails) throw new Error("instagram_send_failed token=SECRETTOKENVALUE");
      return { externalMessageId: "mid_out" };
    },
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
    { enqueueDoctorAlert: vi.fn(async () => undefined) } as unknown as NotificationsService,
    channels as unknown as ChannelsService,
    undefined,
    instagram as unknown as InstagramChannelService,
  );
  return { service, appointments, updates, toolErrors };
}

describe("pilot conversation guards", () => {
  it("books Instagram conversations with the Instagram source and AI actor", async () => {
    const harness = createHarness({
      channel: "instagram",
      complete: (_request, index) =>
        index === 0
          ? bookTurn("2026-12-31T05:00:00.000Z")
          : { text: "Yozib qo'ydim.", inputTokens: 4, outputTokens: 4, toolCalls: [] },
    });
    await harness.service.handleInstagramInboundMessage("clinic01nur", {
      senderId: "chat_1",
      messageId: "mid_book",
      text: "Dilnoza Karimova +998901112233, ertaga 10:00",
    });
    expect(harness.appointments.create).toHaveBeenCalledWith(
      "clinic01nur",
      "ai",
      expect.objectContaining({ source: "instagram" }),
      expect.objectContaining({ actorType: "ai", enforceAvailableSlot: true }),
    );
  });

  it("returns a slot error so the model can offer real free times", async () => {
    const harness = createHarness({
      channel: "telegram_business",
      createImpl: async () => {
        throw new BadRequestException({
          code: "SLOT_UNAVAILABLE",
          message: "Bu vaqt bo'sh slotlar ro'yxatida yo'q.",
          slots: [{ startAt: "2026-12-31T05:00:00.000Z" }],
        });
      },
      complete: (_request, index) =>
        index === 0
          ? bookTurn("2026-12-31T03:00:00.000Z")
          : { text: "Bu vaqt band. 10:00 bo'sh.", inputTokens: 4, outputTokens: 4, toolCalls: [] },
    });
    await harness.service.handleTelegramWebhook({
      business_message: {
        message_id: 44,
        text: "Dilnoza Karimova +998901112233 soat 8:00",
        from: { id: 5, first_name: "Dilnoza" },
        chat: { id: 5 },
        business_connection_id: "bc_1",
      },
    });
    expect(harness.toolErrors).toContain("SLOT_UNAVAILABLE");
  });

  it("cancels only the current conversation patient's appointment", async () => {
    const harness = createHarness({
      channel: "telegram_business",
      updateStatusImpl: async (_clinic, _actor, _id, _input, opts) => {
        const options = opts as { patientId?: string };
        if (options.patientId !== "pat01") {
          throw new Error("not owned");
        }
        return { id: "appt_1" };
      },
      complete: (_request, index) =>
        index === 0
          ? cancelTurn("appt_other")
          : { text: "Bu qabulni bekor qila olmayman.", inputTokens: 4, outputTokens: 4, toolCalls: [] },
    });
    await harness.service.handleTelegramWebhook({
      business_message: {
        message_id: 45,
        text: "Qabulimni bekor qiling",
        from: { id: 5, first_name: "Dilnoza" },
        chat: { id: 5 },
        business_connection_id: "bc_1",
      },
    });
    expect(harness.appointments.updateStatus).toHaveBeenCalledWith(
      "clinic01nur",
      "ai",
      "appt_other",
      expect.objectContaining({ status: "bekor" }),
      expect.objectContaining({ actorType: "ai", patientId: "pat01" }),
    );
  });

  it("marks an Instagram AI reply as failed when send throws", async () => {
    const warn = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const harness = createHarness({
      channel: "instagram",
      sendFails: true,
      complete: () => ({
        text: "Assalomu alaykum.",
        inputTokens: 4,
        outputTokens: 4,
        toolCalls: [],
      }),
    });
    await harness.service.handleInstagramInboundMessage("clinic01nur", {
      senderId: "chat_1",
      messageId: "mid_fail",
      text: "Salom",
    });
    expect(harness.updates.some((row) => row.deliveryStatus === "failed")).toBe(true);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("SECRETTOKENVALUE");
    warn.mockRestore();
  });
});
