import { expect, it, vi } from "vitest";
import type { AiService } from "../ai/ai.service.js";
import type { AppointmentsService } from "../appointments/appointments.service.js";
import type { ChannelsService } from "../channels/channels.service.js";
import type { NotificationsService } from "../notifications/notifications.service.js";
import { ConversationsService } from "./conversations.service.js";

it("delegates business_connection and /start connect updates", async () => {
  const applied: Array<{ kind: string; slug?: string }> = [];
  const channels = {
    applyTelegramWebhook: async (event: { kind: string }, slug?: string) => {
      applied.push({ kind: event.kind, slug });
    },
    resolveClinicIdByBusinessConnection: async () => null,
    allowsAutomation: async () => true,
  };
  const service = new ConversationsService(
    {} as never,
    { llm: { complete: vi.fn(), provider: "mock", model: "m" } } as unknown as AiService,
    {} as AppointmentsService,
    {} as NotificationsService,
    channels as unknown as ChannelsService,
  );

  await service.handleTelegramWebhook(
    {
      business_connection: {
        id: "bc_1",
        user: { id: 5, first_name: "Dr" },
        is_enabled: true,
        can_reply: true,
      },
    },
    "nur",
  );
  await service.handleTelegramWebhook({
    message: {
      message_id: 1,
      text: "/start connect_token",
      from: { id: 5, first_name: "Dr" },
      chat: { id: 5 },
    },
  });

  expect(applied).toEqual([
    { kind: "business_connection", slug: "nur" },
    { kind: "start_connect", slug: undefined },
  ]);
});

it("saves a patient message but does not call the model when the connection is paused", async () => {
  const created: string[] = [];
  const complete = vi.fn();
  const tx = {
    $executeRaw: async () => 0,
    message: {
      findFirst: async () => null,
      create: async ({ data }: { data: { body: string | null } }) => {
        created.push(data.body ?? "");
        return data;
      },
    },
    conversation: {
      findFirst: async () => ({
        id: "conv_1",
        clinicId: "clinicreal1",
        patient: null,
        externalUserName: "A",
        externalBusinessConnectionId: "bc_1",
        status: "ai_active",
      }),
      update: async () => ({}),
    },
    clinic: {
      findFirst: async () => ({ name: "Nur", doctorName: "Dr" }),
    },
  };
  const prisma = {
    $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
  };
  const channels = {
    applyTelegramWebhook: async () => undefined,
    resolveClinicIdByBusinessConnection: async () => "clinicreal1",
    allowsAutomation: async () => false,
  };
  const service = new ConversationsService(
    prisma as never,
    { llm: { complete, provider: "mock", model: "m" } } as unknown as AiService,
    {} as AppointmentsService,
    {} as NotificationsService,
    channels as unknown as ChannelsService,
  );

  await service.handleTelegramWebhook({
    business_message: {
      message_id: 9,
      text: "Ertaga plomba",
      from: { id: 5, first_name: "A" },
      chat: { id: 5 },
      business_connection_id: "bc_1",
    },
  });

  expect(created).toEqual(["Ertaga plomba"]);
  expect(complete).not.toHaveBeenCalled();
});
