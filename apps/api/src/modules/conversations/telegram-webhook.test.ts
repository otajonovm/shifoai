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
    resolveBusinessOwnerTelegramId: async () => null,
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
    resolveBusinessOwnerTelegramId: async () => null,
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

it("stores a Telegram Business owner reply on the patient chat and does not call the model", async () => {
  const created: Array<{ senderType?: string; direction?: string; body: string | null }> = [];
  const conversationLookups: Array<string | undefined> = [];
  const conversationUpdates: Array<Record<string, unknown>> = [];
  const complete = vi.fn();
  const tx = {
    $executeRaw: async () => 0,
    message: {
      findFirst: async () => null,
      create: async ({
        data,
      }: {
        data: { body: string | null; senderType?: string; direction?: string };
      }) => {
        created.push({
          senderType: data.senderType,
          direction: data.direction,
          body: data.body,
        });
        return data;
      },
    },
    conversation: {
      findFirst: async ({ where }: { where?: { externalChatId?: string } }) => {
        conversationLookups.push(where?.externalChatId);
        return {
          id: "conv_patient",
          clinicId: "clinicreal1",
          patient: null,
          externalUserName: "Dilnoza",
          externalChatId: "77",
          externalBusinessConnectionId: "bc_1",
          status: "ai_active",
          handoffReason: null,
          handoffAt: null,
        };
      },
      update: async ({ data }: { data: Record<string, unknown> }) => {
        conversationUpdates.push(data);
        return data;
      },
    },
  };
  const prisma = {
    $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
  };
  const channels = {
    applyTelegramWebhook: async () => undefined,
    resolveClinicIdByBusinessConnection: async () => "clinicreal1",
    resolveBusinessOwnerTelegramId: async () => "900",
    allowsAutomation: async () => true,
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
      message_id: 44,
      text: "Ertaga 10:00 ga yozib qo'ydim",
      from: { id: 900, first_name: "Aziz" },
      chat: { id: 77, first_name: "Dilnoza" },
      business_connection_id: "bc_1",
    },
  });

  expect(conversationLookups).toContain("77");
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

it("drops an unresolved business message instead of writing it to a default clinic", async () => {
  const transaction = vi.fn();
  const channels = {
    applyTelegramWebhook: async () => undefined,
    resolveClinicIdByBusinessConnection: async () => null,
    resolveClinicIdBySlug: async () => null,
    resolveBusinessOwnerTelegramId: async () => null,
    allowsAutomation: async () => true,
  };
  const service = new ConversationsService(
    { $transaction: transaction } as never,
    { llm: { complete: vi.fn(), provider: "mock", model: "m" } } as unknown as AiService,
    {} as AppointmentsService,
    {} as NotificationsService,
    channels as unknown as ChannelsService,
  );

  await service.handleTelegramWebhook({
    business_message: {
      message_id: 3,
      text: "Salom",
      from: { id: 5, first_name: "A" },
      chat: { id: 5 },
      business_connection_id: "bc_unknown",
    },
  });

  expect(transaction).not.toHaveBeenCalled();
});

it("routes an unresolved business message by the webhook clinic slug", async () => {
  const clinicIds: string[] = [];
  let conversation: Record<string, unknown> | null = null;
  const tx = {
    $executeRaw: async () => 0,
    message: {
      findFirst: async () => null,
      create: async ({ data }: { data: { clinicId: string } }) => data,
    },
    conversation: {
      findFirst: async () => conversation,
      create: async ({ data }: { data: { clinicId: string } }) => {
        clinicIds.push(data.clinicId);
        conversation = { id: "conv_slug", ...data, patient: null, status: "ai_active" };
        return conversation;
      },
      update: async () => ({}),
    },
    clinic: {
      findFirst: async () => ({ name: "Nur", doctorName: "Dr" }),
    },
    patient: {
      findFirst: async () => null,
      create: async ({ data }: { data: { clinicId: string } }) => ({ id: "pat_1", ...data }),
    },
  };
  const prisma = {
    $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
  };
  const channels = {
    applyTelegramWebhook: async () => undefined,
    resolveClinicIdByBusinessConnection: async () => null,
    resolveClinicIdBySlug: async (slug: string) => (slug === "nur" ? "clinicnur1" : null),
    resolveBusinessOwnerTelegramId: async () => null,
    allowsAutomation: async () => false,
  };
  const service = new ConversationsService(
    prisma as never,
    { llm: { complete: vi.fn(), provider: "mock", model: "m" } } as unknown as AiService,
    {} as AppointmentsService,
    {} as NotificationsService,
    channels as unknown as ChannelsService,
  );

  await service.handleTelegramWebhook(
    {
      business_message: {
        message_id: 4,
        text: "Qabul",
        from: { id: 8, first_name: "A" },
        chat: { id: 8 },
        business_connection_id: "bc_pending",
      },
    },
    "nur",
  );

  expect(clinicIds).toEqual(["clinicnur1"]);
});
