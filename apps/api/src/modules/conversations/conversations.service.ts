import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  buildUserTurn,
  DENTAL_ADMIN_SYSTEM_PROMPT,
  detectEmergency,
  estimateCostUsd,
  evaluateAiGuard,
  maskPii,
  preferLanguage,
  startOfClinicDayUtc,
  type AiProvider,
  type AiToolCall,
} from "@shifoai/ai";
import {
  createTelegramBusinessAdapterFromEnv,
  type ChannelAdapter,
  type InboundMessage,
} from "@shifoai/channels";
import { withClinic, type ClinicTransaction, type PrismaClient } from "@shifoai/db";
import {
  dbStatusToUi,
  type ConversationDetail,
  type ConversationListItem,
  type ConversationListQuery,
  type ConversationListResponse,
  type MessageItem,
  type SendDoctorReply,
  type SimulateInboundMessage,
  type ToggleHandoff,
} from "@shifoai/schemas";
import { PRISMA } from "../../common/prisma.module.js";
import { AiService } from "../ai/ai.service.js";
import { AppointmentsService } from "../appointments/appointments.service.js";
import { NotificationsService } from "../notifications/notifications.service.js";

const WINDOW_MS = 24 * 60 * 60 * 1000;

type ConversationRow = {
  id: string;
  clinicId: string;
  patientId: string | null;
  channel: "telegram_business" | "demo" | "instagram" | "whatsapp";
  externalChatId: string | null;
  externalBusinessConnectionId: string | null;
  externalUserName: string | null;
  status: "ai_active" | "handed_off" | "resolved";
  handoffReason: string | null;
  handoffAt: Date | null;
  lastPatientMessageAt: Date | null;
  lastMessageAt: Date | null;
  unreadCount: number;
  patient?: { fullName: string; phoneE164: string | null } | null;
  messages?: Array<{
    id: string;
    body: string | null;
    metadata: unknown;
    senderType: string;
    createdAt: Date;
  }>;
};

function within24h(lastPatientMessageAt: Date | null, now = new Date()): boolean {
  if (!lastPatientMessageAt) return false;
  return now.getTime() - lastPatientMessageAt.getTime() <= WINDOW_MS;
}

function emergencyFromMessages(
  messages: Array<{ metadata: unknown }> | undefined,
): boolean {
  return Boolean(
    messages?.some((m) => {
      const meta = m.metadata as { emergency?: boolean } | null;
      return meta?.emergency === true;
    }),
  );
}

function mapListItem(row: ConversationRow, now = new Date()): ConversationListItem {
  const lastBody = row.messages?.[0]?.body ?? null;
  return {
    id: row.id,
    clinicId: row.clinicId,
    patientId: row.patientId,
    patientName: row.patient?.fullName ?? row.externalUserName,
    channel: row.channel,
    externalChatId: row.externalChatId,
    externalUserName: row.externalUserName,
    status: row.status,
    handoffReason: row.handoffReason,
    handoffAt: row.handoffAt?.toISOString() ?? null,
    lastPatientMessageAt: row.lastPatientMessageAt?.toISOString() ?? null,
    lastMessageAt: row.lastMessageAt?.toISOString() ?? null,
    unreadCount: row.unreadCount,
    preview: lastBody,
    within24hWindow: within24h(row.lastPatientMessageAt, now),
    emergencyFlagged: emergencyFromMessages(row.messages),
  };
}

function mapMessage(row: {
  id: string;
  conversationId: string;
  direction: "inbound" | "outbound";
  senderType: "patient" | "ai" | "doctor" | "system";
  body: string | null;
  externalMessageId: string | null;
  metadata: unknown;
  createdAt: Date;
}): MessageItem {
  return {
    id: row.id,
    conversationId: row.conversationId,
    direction: row.direction,
    senderType: row.senderType,
    body: row.body,
    externalMessageId: row.externalMessageId,
    metadata: (row.metadata as Record<string, unknown>) ?? {},
    createdAt: row.createdAt.toISOString(),
  };
}

function normalizeUzPhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, "");
  if (digits.startsWith("+998") && digits.length === 13) return digits;
  if (digits.startsWith("998") && digits.length === 12) return `+${digits}`;
  if (digits.startsWith("0") && digits.length === 10) return `+998${digits.slice(1)}`;
  if (/^\d{9}$/.test(digits)) return `+998${digits}`;
  return digits.startsWith("+") ? digits : `+${digits}`;
}

@Injectable()
export class ConversationsService {
  private readonly channel: ChannelAdapter;
  private readonly llm: AiProvider;

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    ai: AiService,
    private readonly appointments: AppointmentsService,
    private readonly notifications: NotificationsService,
  ) {
    this.channel = createTelegramBusinessAdapterFromEnv();
    this.llm = ai.llm;
  }

  list(clinicId: string, query: ConversationListQuery): Promise<ConversationListResponse> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const where: Record<string, unknown> = { clinicId };
      if (query.status === "AI_ACTIVE") where.status = "ai_active";
      if (query.status === "HANDED_OFF") where.status = "handed_off";
      if (query.status === "RESOLVED") where.status = "resolved";

      const q = query.q.trim();
      if (q) {
        where.OR = [
          { externalUserName: { contains: q, mode: "insensitive" } },
          { patient: { fullName: { contains: q, mode: "insensitive" } } },
          { handoffReason: { contains: q, mode: "insensitive" } },
        ];
      }

      const rows = await tx.conversation.findMany({
        where,
        include: {
          patient: { select: { fullName: true, phoneE164: true } },
          messages: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { id: true, body: true, metadata: true, senderType: true, createdAt: true },
          },
        },
        orderBy: [{ status: "asc" }, { lastMessageAt: "desc" }],
      });

      return { items: rows.map((row) => mapListItem(row as ConversationRow)) };
    });
  }

  getById(clinicId: string, id: string): Promise<ConversationDetail> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const row = await tx.conversation.findFirst({
        where: { id, clinicId },
        include: {
          patient: { select: { id: true, fullName: true, phoneE164: true } },
          messages: { orderBy: { createdAt: "asc" } },
        },
      });
      if (!row) throw new NotFoundException();

      const upcoming = row.patientId
        ? await tx.appointment.findMany({
            where: {
              clinicId,
              patientId: row.patientId,
              startsAt: { gte: new Date() },
              status: { in: ["scheduled", "confirmed"] },
            },
            include: { service: { select: { name: true } } },
            orderBy: { startsAt: "asc" },
            take: 5,
          })
        : [];

      if (row.unreadCount > 0) {
        await tx.conversation.update({
          where: { id: row.id },
          data: { unreadCount: 0 },
        });
      }

      const list = mapListItem({
        ...(row as ConversationRow),
        patient: row.patient,
        messages: row.messages.slice(-1),
      });

      return {
        ...list,
        unreadCount: 0,
        messages: row.messages.map((m) =>
          mapMessage({
            ...m,
            conversationId: row.id,
          }),
        ),
        linkedPatient: row.patient
          ? {
              id: row.patient.id,
              fullName: row.patient.fullName,
              phoneE164: row.patient.phoneE164,
            }
          : null,
        upcomingAppointments: upcoming.map((a) => ({
          id: a.id,
          startAt: a.startsAt.toISOString(),
          serviceName: a.service?.name ?? null,
          status: dbStatusToUi(a.status, a.startsAt),
        })),
      };
    });
  }

  async reply(
    clinicId: string,
    id: string,
    input: SendDoctorReply,
    actorId: string,
  ): Promise<MessageItem> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const conversation = await tx.conversation.findFirst({ where: { id, clinicId } });
      if (!conversation) throw new NotFoundException();

      const now = new Date();
      const message = await tx.message.create({
        data: {
          clinicId,
          conversationId: id,
          direction: "outbound",
          senderType: "doctor",
          body: input.body,
          metadata: { actorId },
        },
      });

      await tx.conversation.update({
        where: { id },
        data: {
          status: "handed_off",
          handoffReason: conversation.handoffReason ?? "Shifokor javob yozdi",
          handoffAt: conversation.handoffAt ?? now,
          lastMessageAt: now,
          unreadCount: 0,
        },
      });

      if (
        conversation.channel === "telegram_business" &&
        conversation.externalChatId &&
        within24h(conversation.lastPatientMessageAt, now)
      ) {
        try {
          const sent = await this.channel.sendText({
            chatId: conversation.externalChatId,
            text: input.body,
            businessConnectionId: conversation.externalBusinessConnectionId,
          });
          await tx.message.update({
            where: { id: message.id },
            data: { externalMessageId: sent.externalMessageId },
          });
        } catch {
          // Local/dev may have no Telegram token — keep DB message.
        }
      }

      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId,
          action: "conversation.reply",
          entityType: "conversation",
          entityId: id,
          metadata: {},
        },
      });

      return mapMessage({ ...message, conversationId: id, externalMessageId: message.externalMessageId });
    });
  }

  async handoff(
    clinicId: string,
    id: string,
    input: ToggleHandoff,
    actorId: string,
  ): Promise<ConversationListItem> {
    const updated = await withClinic(this.prisma, clinicId, async (tx) => {
      const conversation = await tx.conversation.findFirst({
        where: { id, clinicId },
        include: {
          patient: { select: { fullName: true, phoneE164: true } },
          messages: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { id: true, body: true, metadata: true, senderType: true, createdAt: true },
          },
        },
      });
      if (!conversation) throw new NotFoundException();

      const now = new Date();
      const row = await tx.conversation.update({
        where: { id },
        data:
          input.mode === "HANDED_OFF"
            ? {
                status: "handed_off",
                handoffReason: input.reason ?? conversation.handoffReason ?? "Shifokorga uzatildi",
                handoffAt: now,
              }
            : {
                status: "ai_active",
                handoffReason: null,
                handoffAt: null,
              },
        include: {
          patient: { select: { fullName: true, phoneE164: true } },
          messages: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { id: true, body: true, metadata: true, senderType: true, createdAt: true },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId,
          action: "conversation.handoff",
          entityType: "conversation",
          entityId: id,
          metadata: { mode: input.mode },
        },
      });

      return row as ConversationRow;
    });

    if (input.mode === "HANDED_OFF") {
      await this.notifications.enqueueDoctorAlert({
        clinicId,
        eventType: "HANDOFF_REQUESTED",
        patientLabel: updated.patient?.fullName ?? updated.externalUserName,
        detail: updated.handoffReason,
      });
    }

    return mapListItem(updated);
  }

  async simulate(
    clinicId: string,
    input: SimulateInboundMessage,
    actorId: string,
  ): Promise<ConversationDetail> {
    const conversationId = await withClinic(this.prisma, clinicId, async (tx) => {
      let conversation = input.conversationId
        ? await tx.conversation.findFirst({ where: { id: input.conversationId, clinicId } })
        : await tx.conversation.findFirst({
            where: { clinicId, channel: "demo", externalChatId: "demo-ai-test" },
          });

      if (!conversation) {
        conversation = await tx.conversation.create({
          data: {
            clinicId,
            channel: "demo",
            externalChatId: "demo-ai-test",
            externalUserName: input.patientName ?? "AI sinov bemori",
            status: "ai_active",
            lastMessageAt: new Date(),
          },
        });
      }
      return conversation.id;
    });

    await this.ingestPatientText({
      clinicId,
      conversationId,
      text: input.text,
      externalMessageId: `sim_${Date.now()}`,
      externalUserName: input.patientName ?? null,
      channel: "demo",
      actorId,
    });

    return this.getById(clinicId, conversationId);
  }

  verifyTelegramSecret(header: string | undefined): boolean {
    return this.channel.verifyWebhookSecret(header);
  }

  async handleTelegramWebhook(raw: unknown): Promise<{ accepted: true; duplicate?: boolean }> {
    const event = this.channel.parseWebhook(raw);

    if (event.kind === "business_connection") {
      await this.prisma.$transaction(async () => {
        // Without clinic slug routing, attach to the seeded demo clinic when present.
        const clinicId = "clinic01nur";
        await withClinic(this.prisma, clinicId, async (tx) => {
          await tx.channelConnection.upsert({
            where: {
              clinicId_channel_businessConnectionId: {
                clinicId,
                channel: "telegram_business",
                businessConnectionId: event.businessConnectionId,
              },
            },
            create: {
              clinicId,
              channel: "telegram_business",
              businessConnectionId: event.businessConnectionId,
              botUsername: event.userName,
              status: event.isEnabled ? "active" : "disconnected",
            },
            update: {
              status: event.isEnabled ? "active" : "disconnected",
              botUsername: event.userName,
            },
          });
        });
      });
      return { accepted: true };
    }

    if (event.kind === "business_message" || event.kind === "edited_business_message") {
      return this.ingestTelegramInbound(event.inbound);
    }

    return { accepted: true };
  }

  private async ingestTelegramInbound(
    inbound: InboundMessage,
  ): Promise<{ accepted: true; duplicate?: boolean }> {
    const clinicId = "clinic01nur";
    const prepared = await withClinic(this.prisma, clinicId, async (tx) => {
      if (inbound.externalMessageId) {
        const existing = await tx.message.findFirst({
          where: { clinicId, externalMessageId: inbound.externalMessageId },
        });
        if (existing) return { duplicate: true as const, conversationId: existing.conversationId };
      }

      let conversation = await tx.conversation.findFirst({
        where: {
          clinicId,
          channel: "telegram_business",
          externalChatId: inbound.externalUserId,
        },
      });

      if (!conversation) {
        conversation = await tx.conversation.create({
          data: {
            clinicId,
            channel: "telegram_business",
            externalChatId: inbound.externalUserId,
            externalBusinessConnectionId: inbound.businessConnectionId ?? null,
            externalUserName: inbound.externalUserName ?? null,
            status: "ai_active",
            lastMessageAt: new Date(),
          },
        });
      }

      return { duplicate: false as const, conversationId: conversation.id };
    });

    if (prepared.duplicate) return { accepted: true, duplicate: true };

    await this.ingestPatientText({
      clinicId,
      conversationId: prepared.conversationId,
      text: inbound.text ?? "",
      externalMessageId: inbound.externalMessageId,
      externalUserName: inbound.externalUserName ?? null,
      channel: "telegram_business",
      businessConnectionId: inbound.businessConnectionId ?? null,
    });

    return { accepted: true };
  }

  private async ingestPatientText(params: {
    clinicId: string;
    conversationId: string;
    text: string;
    externalMessageId?: string | null;
    externalUserName?: string | null;
    channel: "telegram_business" | "demo";
    businessConnectionId?: string | null;
    actorId?: string;
  }): Promise<void> {
    const saved = await withClinic(this.prisma, params.clinicId, async (tx) => {
      const conversation = await tx.conversation.findFirst({
        where: { id: params.conversationId, clinicId: params.clinicId },
        include: { patient: true },
      });
      if (!conversation) throw new NotFoundException();

      if (params.externalMessageId) {
        const dup = await tx.message.findFirst({
          where: { clinicId: params.clinicId, externalMessageId: params.externalMessageId },
        });
        if (dup) return null;
      }

      const now = new Date();
      const emergency = detectEmergency(params.text);
      await tx.message.create({
        data: {
          clinicId: params.clinicId,
          conversationId: conversation.id,
          direction: "inbound",
          senderType: "patient",
          body: params.text,
          externalMessageId: params.externalMessageId ?? null,
          metadata: emergency.isEmergency ? { emergency: true, reason: emergency.reason } : {},
        },
      });

      await tx.conversation.update({
        where: { id: conversation.id },
        data: {
          lastPatientMessageAt: now,
          lastMessageAt: now,
          unreadCount: { increment: 1 },
          externalUserName: params.externalUserName ?? conversation.externalUserName,
          externalBusinessConnectionId:
            params.businessConnectionId ?? conversation.externalBusinessConnectionId,
        },
      });

      return {
        conversation,
        emergency,
        now,
        clinicName: (await tx.clinic.findFirst({ where: { id: params.clinicId } }))?.name ?? "Klinika",
        doctorName:
          (await tx.clinic.findFirst({ where: { id: params.clinicId } }))?.doctorName ?? "Shifokor",
      };
    });

    if (!saved) return;

    const patientLabel =
      saved.conversation.patient?.fullName ?? saved.conversation.externalUserName ?? "Bemor";

    if (saved.emergency.isEmergency) {
      const lang = preferLanguage(params.text);
      const reply =
        (lang === "ru" ? saved.emergency.replyRu : saved.emergency.replyUz) ?? "";
      await withClinic(this.prisma, params.clinicId, async (tx) => {
        await this.persistAiReply(tx, params.clinicId, saved.conversation.id, reply, {
          emergency: true,
        });
        await tx.conversation.update({
          where: { id: saved.conversation.id },
          data: {
            status: "handed_off",
            handoffReason: "Favqulodda holat — 103",
            handoffAt: saved.now,
          },
        });
      });
      await this.notifications.enqueueDoctorAlert({
        clinicId: params.clinicId,
        eventType: "EMERGENCY_103",
        patientLabel,
        detail: saved.emergency.reason ?? "Favqulodda holat",
      });
      return;
    }

    if (saved.conversation.status === "handed_off") {
      return;
    }

    const guard = await withClinic(this.prisma, params.clinicId, async (tx) => {
      const clinic = await tx.clinic.findFirstOrThrow({ where: { id: params.clinicId } });
      const todayRunCount = await tx.aiRun.count({
        where: {
          clinicId: params.clinicId,
          createdAt: { gte: startOfClinicDayUtc(saved.now, clinic.timezone || "Asia/Tashkent") },
        },
      });
      return {
        decision: evaluateAiGuard({
          aiEnabled: clinic.aiEnabled,
          dailyAiRunLimit: clinic.dailyAiRunLimit,
          todayRunCount,
        }),
        clinicName: clinic.name,
      };
    });

    if (!guard.decision.allowed) {
      const blocked = guard.decision;
      const reason =
        blocked.reason === "AI_DISABLED"
          ? "AI o'chirilgan — shifokorga uzatildi"
          : "AI kunlik limiti — shifokorga uzatildi";
      const reply =
        preferLanguage(params.text) === "ru"
          ? "Сейчас подключу врача — он скоро ответит."
          : "Hozir shifokorga ulayman — u tez orada javob beradi.";
      await withClinic(this.prisma, params.clinicId, async (tx) => {
        await tx.aiRun.create({
          data: {
            clinicId: params.clinicId,
            conversationId: saved.conversation.id,
            kind: "conversation_turn",
            provider: this.llm.provider,
            model: this.llm.model,
            promptTokens: 0,
            completionTokens: 0,
            totalTokens: 0,
            inputTokens: 0,
            outputTokens: 0,
            estimatedCostUsd: 0,
            latencyMs: 0,
            status: "rate_limited",
            errorCode: blocked.errorCode,
          },
        });
        await this.persistAiReply(tx, params.clinicId, saved.conversation.id, reply, {
          rateLimited: true,
          errorCode: blocked.errorCode,
        });
        await tx.conversation.update({
          where: { id: saved.conversation.id },
          data: {
            status: "handed_off",
            handoffReason: reason,
            handoffAt: saved.now,
          },
        });
      });
      await this.notifications.enqueueDoctorAlert({
        clinicId: params.clinicId,
        eventType: "HANDOFF_REQUESTED",
        patientLabel,
        detail: reason,
      });
      return;
    }

    const knownNames = saved.conversation.patient?.fullName
      ? [saved.conversation.patient.fullName]
      : [];
    const { masked } = maskPii(params.text, knownNames);
    const startedAt = Date.now();
    let completion;
    let runStatus: "success" | "error" = "success";
    let errorCode: string | null = null;
    try {
      completion = await this.llm.complete({
        messages: [
          { role: "system", content: DENTAL_ADMIN_SYSTEM_PROMPT },
          {
            role: "user",
            content: buildUserTurn({
              maskedPatientText: masked,
              clinicName: saved.clinicName,
              doctorName: saved.doctorName,
              within24h: within24h(saved.now, saved.now),
            }),
          },
        ],
      });
    } catch (error) {
      runStatus = "error";
      errorCode = error instanceof Error ? error.message.slice(0, 120) : "LLM_ERROR";
      completion = {
        text:
          preferLanguage(params.text) === "ru"
            ? "Техническая ошибка. Подключаю врача."
            : "Texnik xato. Shifokorga ulayman.",
        inputTokens: 0,
        outputTokens: 0,
        toolCalls: [
          {
            name: "handoff_to_doctor" as const,
            arguments: { reason: "AI xatosi" },
          },
        ],
      };
    }
    const latencyMs = Date.now() - startedAt;
    const promptTokens = completion.inputTokens;
    const completionTokens = completion.outputTokens;
    const totalTokens = promptTokens + completionTokens;
    const estimatedCostUsd = estimateCostUsd({
      provider: this.llm.provider,
      promptTokens,
      completionTokens,
    });

    let replyText = completion.text.replace(/```json[\s\S]*?```/g, "").trim();
    const toolCalls = completion.toolCalls ?? [];
    let handoffReason: string | null = null;
    let linkedPatientId: string | null = null;
    let booked: { whenLabel: string; detail: string } | null = null;

    for (const call of toolCalls) {
      const toolResult = await this.executeTool(params.clinicId, saved.conversation.id, call);
      if (toolResult.handoff) {
        handoffReason = toolResult.handoffReason ?? "AI shifokorga uzatdi";
      }
      if (toolResult.patientId) linkedPatientId = toolResult.patientId;
      if (toolResult.booking) booked = toolResult.booking;
      if (toolResult.userVisibleNote) {
        replyText = `${replyText}\n\n${toolResult.userVisibleNote}`.trim();
      }
    }

    if (!replyText) {
      replyText =
        preferLanguage(params.text) === "ru"
          ? "Спасибо! Чем ещё помочь?"
          : "Rahmat! Yana qanday yordam bera olaman?";
    }

    await withClinic(this.prisma, params.clinicId, async (tx) => {
      await tx.aiRun.create({
        data: {
          clinicId: params.clinicId,
          conversationId: saved.conversation.id,
          kind: "conversation_turn",
          provider: this.llm.provider,
          model: this.llm.model,
          promptTokens,
          completionTokens,
          totalTokens,
          inputTokens: promptTokens,
          outputTokens: completionTokens,
          estimatedCostUsd,
          latencyMs,
          status: runStatus,
          errorCode,
          costUzs: 0,
        },
      });
      await this.persistAiReply(tx, params.clinicId, saved.conversation.id, replyText, {
        toolCalls: toolCalls.map((c) => c.name),
      });
      await tx.conversation.update({
        where: { id: saved.conversation.id },
        data: {
          ...(handoffReason
            ? {
                status: "handed_off" as const,
                handoffReason,
                handoffAt: new Date(),
              }
            : {}),
          ...(linkedPatientId ? { patientId: linkedPatientId } : {}),
        },
      });
    });

    if (booked) {
      await this.notifications.enqueueDoctorAlert({
        clinicId: params.clinicId,
        eventType: "NEW_AI_BOOKING",
        patientLabel,
        whenLabel: booked.whenLabel,
        detail: booked.detail,
      });
    }
    if (handoffReason) {
      await this.notifications.enqueueDoctorAlert({
        clinicId: params.clinicId,
        eventType: "HANDOFF_REQUESTED",
        patientLabel,
        detail: handoffReason,
      });
    }

    if (
      params.channel === "telegram_business" &&
      saved.conversation.externalChatId &&
      within24h(saved.now, saved.now)
    ) {
      try {
        await this.channel.sendText({
          chatId: saved.conversation.externalChatId,
          text: replyText,
          businessConnectionId:
            params.businessConnectionId ?? saved.conversation.externalBusinessConnectionId,
        });
      } catch {
        // ignore outbound failures in local/dev
      }
    }
  }

  private async persistAiReply(
    tx: ClinicTransaction,
    clinicId: string,
    conversationId: string,
    body: string,
    metadata: Record<string, string | boolean | string[] | number | null>,
  ): Promise<void> {
    const now = new Date();
    await tx.message.create({
      data: {
        clinicId,
        conversationId,
        direction: "outbound",
        senderType: "ai",
        body,
        metadata,
      },
    });
    await tx.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: now },
    });
  }

  private async executeTool(
    clinicId: string,
    conversationId: string,
    call: AiToolCall,
  ): Promise<{
    userVisibleNote?: string;
    handoff?: boolean;
    handoffReason?: string;
    patientId?: string;
    booking?: { whenLabel: string; detail: string };
  }> {
    if (call.name === "handoff_to_doctor") {
      return {
        handoff: true,
        handoffReason: String(call.arguments["reason"] ?? "AI handoff"),
        userVisibleNote: "Suhbat shifokorga uzatildi.",
      };
    }

    if (call.name === "get_clinic_services") {
      const services = await withClinic(this.prisma, clinicId, (tx) =>
        tx.service.findMany({
          where: { clinicId, isActive: true },
          orderBy: { sortOrder: "asc" },
        }),
      );
      const lines = services.map(
        (s) => `• ${s.name} — ${s.durationMinutes} daqiqa — ${s.priceUzs.toLocaleString("uz-UZ")} so'm`,
      );
      return { userVisibleNote: lines.length ? lines.join("\n") : "Faol xizmat yo'q." };
    }

    if (call.name === "check_available_slots") {
      const date = String(call.arguments["date"] ?? "");
      const serviceId = String(call.arguments["serviceId"] ?? "");
      if (!date || !serviceId) return { userVisibleNote: "Sana yoki xizmat yetarli emas." };
      const slots = await this.appointments.slots(clinicId, { date, serviceId });
      const shown = slots.slots.slice(0, 5).map((s) => s.startAt);
      return {
        userVisibleNote: shown.length
          ? `Bo'sh vaqtlar: ${shown.join(", ")}`
          : "Bu kunda bo'sh slot yo'q.",
      };
    }

    if (call.name === "book_appointment") {
      const patientName = String(call.arguments["patientName"] ?? "").trim();
      const phone = normalizeUzPhone(String(call.arguments["phone"] ?? ""));
      const serviceId = String(call.arguments["serviceId"] ?? "");
      const startsAt = String(call.arguments["startsAt"] ?? "");
      if (!patientName || !phone || !serviceId || !startsAt) {
        return { userVisibleNote: "Bron uchun ism, telefon, xizmat va vaqt kerak." };
      }

      const patient = await withClinic(this.prisma, clinicId, async (tx) => {
        let row = await tx.patient.findFirst({
          where: { clinicId, phoneE164: phone, mergedIntoId: null },
        });
        if (!row) {
          row = await tx.patient.create({
            data: {
              clinicId,
              fullName: patientName,
              phoneE164: phone,
              familyRelation: "O'zi",
            },
          });
        }
        return row;
      });

      try {
        const appt = await this.appointments.create(clinicId, "ai", {
          patientId: patient.id,
          serviceId,
          startAt: startsAt,
          notes: "AI (Telegram/demo) orqali yozildi",
          source: "telegram_business",
        });
        await withClinic(this.prisma, clinicId, (tx) =>
          tx.conversation.update({
            where: { id: conversationId },
            data: { patientId: patient.id },
          }),
        );
        return {
          patientId: patient.id,
          userVisibleNote: `Qabul yozildi: ${appt.startAt}`,
          booking: {
            whenLabel: appt.startAt,
            detail: appt.serviceName ?? "Qabul",
          },
        };
      } catch (error) {
        if (error instanceof ConflictException) {
          return { userVisibleNote: "Bu vaqt band (SLOT_CONFLICT). Boshqa slot tanlang." };
        }
        throw error;
      }
    }

    if (call.name === "cancel_appointment") {
      const appointmentId = String(call.arguments["appointmentId"] ?? "");
      const reason = String(call.arguments["reason"] ?? "AI bekor qildi");
      if (!appointmentId) return { userVisibleNote: "appointmentId kerak." };
      await this.appointments.updateStatus(clinicId, "ai", appointmentId, {
        status: "bekor",
        cancelledReason: reason,
      });
      return { userVisibleNote: "Qabul bekor qilindi." };
    }

    return {};
  }
}
