import { expect, it, vi } from "vitest";
import type { AiService } from "../ai/ai.service.js";
import type { AppointmentsService } from "../appointments/appointments.service.js";
import type { ChannelsService } from "../channels/channels.service.js";
import type { InstagramChannelService } from "../channels/instagram.service.js";
import type { NotificationsService } from "../notifications/notifications.service.js";
import { ConversationsService } from "./conversations.service.js";

function createService(options: {
  complete?: ReturnType<typeof vi.fn>;
  created: Array<{ senderType?: string; direction?: string; body: string | null }>;
  conversationUpdates: Array<Record<string, unknown>>;
  allowsAutomation?: boolean;
}) {
  const complete = options.complete ?? vi.fn();
  const tx = {
    $executeRaw: async () => 0,
    message: {
      findFirst: async () => null,
      create: async ({
        data,
      }: {
        data: { body: string | null; senderType?: string; direction?: string };
      }) => {
        options.created.push({
          senderType: data.senderType,
          direction: data.direction,
          body: data.body,
        });
        return data;
      },
    },
    patient: {
      findFirst: async () => null,
      create: async () => ({ id: "pat_ig" }),
    },
    conversation: {
      findFirst: async () => ({
        id: "conv_ig",
        clinicId: "clinicreal1",
        patient: null,
        patientId: "pat_ig",
        externalUserName: "Instagram bemor",
        externalChatId: "patient_1",
        status: "ai_active",
        handoffReason: null,
        handoffAt: null,
      }),
      create: async () => ({
        id: "conv_ig",
        clinicId: "clinicreal1",
        patientId: "pat_ig",
        status: "ai_active",
      }),
      update: async ({ data }: { data: Record<string, unknown> }) => {
        options.conversationUpdates.push(data);
        return data;
      },
    },
    clinic: {
      findFirst: async () => ({ name: "Nur", doctorName: "Dr" }),
    },
  };
  const prisma = {
    $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
  };
  const instagram = {
    clinicIdForAccount: async () => "clinicreal1",
    markWebhook: async () => undefined,
    allowsAutomation: async () => options.allowsAutomation ?? true,
    sendText: async () => ({ externalMessageId: "mid_out" }),
  };
  return new ConversationsService(
    prisma as never,
    { llm: { complete, provider: "mock", model: "m" } } as unknown as AiService,
    {} as AppointmentsService,
    {} as NotificationsService,
    {} as ChannelsService,
    undefined,
    instagram as unknown as InstagramChannelService,
  );
}

it("stores an inbound Instagram DM and can skip the model when AI is disabled", async () => {
  const created: Array<{ senderType?: string; direction?: string; body: string | null }> = [];
  const conversationUpdates: Array<Record<string, unknown>> = [];
  const complete = vi.fn();
  const service = createService({
    complete,
    created,
    conversationUpdates,
    allowsAutomation: false,
  });

  await service.handleInstagramWebhook({
    object: "instagram",
    entry: [
      {
        id: "178414000",
        messaging: [
          {
            sender: { id: "patient_1" },
            recipient: { id: "178414000" },
            timestamp: 1,
            message: { mid: "mid_in", text: "Ertaga plomba" },
          },
        ],
      },
    ],
  });

  expect(created).toEqual([
    { senderType: "patient", direction: "inbound", body: "Ertaga plomba" },
  ]);
  expect(complete).not.toHaveBeenCalled();
});

it("stores an inbound Unified Login changes[] DM", async () => {
  const created: Array<{ senderType?: string; direction?: string; body: string | null }> = [];
  const conversationUpdates: Array<Record<string, unknown>> = [];
  const complete = vi.fn();
  const service = createService({
    complete,
    created,
    conversationUpdates,
    allowsAutomation: false,
  });

  await service.handleInstagramWebhook({
    object: "instagram",
    entry: [
      {
        id: "178414000",
        changes: [
          {
            field: "messages",
            value: {
              sender: { id: "patient_1" },
              recipient: { id: "178414000" },
              timestamp: 1,
              message: { mid: "mid_changes", text: "Ertaga plomba" },
            },
          },
        ],
      },
    ],
  });

  expect(created).toEqual([
    { senderType: "patient", direction: "inbound", body: "Ertaga plomba" },
  ]);
  expect(complete).not.toHaveBeenCalled();
});

it("stores an Instagram echo as a doctor reply, pauses AI, and does not call the model", async () => {
  const created: Array<{ senderType?: string; direction?: string; body: string | null }> = [];
  const conversationUpdates: Array<Record<string, unknown>> = [];
  const complete = vi.fn();
  const service = createService({ complete, created, conversationUpdates });

  await service.handleInstagramWebhook({
    object: "instagram",
    entry: [
      {
        id: "178414000",
        messaging: [
          {
            sender: { id: "178414000" },
            recipient: { id: "patient_1" },
            timestamp: 2,
            message: { mid: "mid_echo", text: "Ertaga 10:00 ga yozib qo'ydim", is_echo: true },
          },
        ],
      },
    ],
  });

  expect(created).toEqual([
    {
      senderType: "doctor",
      direction: "outbound",
      body: "Ertaga 10:00 ga yozib qo'ydim",
    },
  ]);
  expect(complete).not.toHaveBeenCalled();
  expect(conversationUpdates.some((row) => row.status === "handed_off")).toBe(true);
});
