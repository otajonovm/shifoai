import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import {
  buildDentalAdminSystemPrompt,
  buildMaskedHistoryContents,
  detectEmergency,
  estimateCostUsd,
  evaluateAiGuard,
  maskPii,
  normalizeAiBookingPhone,
  parseStyleProfile,
  selectPatientByPhoneAndName,
  preferLanguage,
  runToolCallingLoop,
  sanitizePatientReply,
  startOfClinicDayUtc,
  unmaskPii,
  type AiProvider,
  type AiToolCall,
  type ToolFunctionResponse,
} from "@shifoai/ai";
import {
  createTelegramBusinessAdapterFromEnv,
  parseInstagramWebhook,
  sanitizeInstagramLogMessage,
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
import { AiStyleService } from "../ai-style/ai-style.service.js";
import { AppointmentsService } from "../appointments/appointments.service.js";
import { bookingSourceForChannel } from "../appointments/booking-rules.js";
import { within24h } from "./messaging-window.js";
import { ChannelsService } from "../channels/channels.service.js";
import { InstagramChannelService } from "../channels/instagram.service.js";
import { FeaturesService } from "../../features/features.service.js";
import { NotificationsService } from "../notifications/notifications.service.js";

function recallResponseKind(text: string): "positive" | "negative" | "unclear" {
  const positive = /(^|[^\p{L}\p{N}])(ha|haqa|tasdiq|yozil|band|kelaman|roziman|да|подтверждаю|подтверд)(?=$|[^\p{L}\p{N}])/u;
  const negative = /(^|[^\p{L}\p{N}])(yoq|yo'q|rad|kerak emas|xohlamayman|нет|отказ)(?=$|[^\p{L}\p{N}])/u;
  if (positive.test(text)) return "positive";
  if (negative.test(text)) return "negative";
  return "unclear";
}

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
  deliveryStatus?: "pending" | "sent" | "failed";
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
    deliveryStatus: row.deliveryStatus ?? "sent",
    createdAt: row.createdAt.toISOString(),
  };
}

function sanitizeChannelError(error: unknown): string {
  const raw = error instanceof Error ? error.message : "send_failed";
  return raw.replace(/[A-Za-z0-9_\-]{16,}/g, "[redacted]").slice(0, 120);
}

function unmaskToolCall(call: AiToolCall, tokens: Record<string, string>): AiToolCall {
  const args: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(call.arguments)) {
    args[key] = typeof value === "string" ? unmaskPii(value, tokens) : value;
  }
  return { ...call, arguments: args };
}

function tashkentHm(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tashkent",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
}

function workingHoursBreaks(value: unknown): Array<{ start: string; end: string }> {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const start = "start" in item && typeof item.start === "string" ? item.start : "";
    const end = "end" in item && typeof item.end === "string" ? item.end : "";
    return start && end ? [{ start, end }] : [];
  });
}

@Injectable()
export class ConversationsService {
  private readonly logger = new Logger(ConversationsService.name);
  private readonly channel: ChannelAdapter;
  private readonly llm: AiProvider;

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(AiService) ai: AiService,
    @Inject(AppointmentsService) private readonly appointments: AppointmentsService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(ChannelsService) private readonly channels: ChannelsService,
    @Optional() @Inject(AiStyleService) private readonly style?: AiStyleService,
    @Optional() @Inject(InstagramChannelService) private readonly instagram?: InstagramChannelService,
    @Optional() @Inject(FeaturesService) private readonly features?: FeaturesService,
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
          deliveryStatus: conversation.channel === "demo" ? "sent" : "pending",
        },
      });
      let deliveryStatus: "pending" | "sent" | "failed" =
        conversation.channel === "demo" ? "sent" : "pending";
      let externalMessageId = message.externalMessageId;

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
            data: {
              externalMessageId: sent.externalMessageId,
              deliveryStatus: "sent",
            },
          });
          deliveryStatus = "sent";
          externalMessageId = sent.externalMessageId;
        } catch (error) {
          this.logger.warn(
            JSON.stringify({
              event: "telegram_doctor_reply_send_failed",
              clinicId,
              errorMessage: sanitizeChannelError(error),
            }),
          );
          await tx.message.update({
            where: { id: message.id },
            data: { deliveryStatus: "failed" },
          });
          deliveryStatus = "failed";
        }
      } else if (conversation.channel === "telegram_business") {
        this.logger.warn(
          JSON.stringify({
            event: "telegram_doctor_reply_window_closed",
            clinicId,
          }),
        );
        await tx.message.update({
          where: { id: message.id },
          data: { deliveryStatus: "failed" },
        });
        deliveryStatus = "failed";
      }

      if (
        conversation.channel === "instagram" &&
        conversation.externalChatId &&
        within24h(conversation.lastPatientMessageAt, now)
      ) {
        try {
          const sent = await this.instagram?.sendText(
            clinicId,
            conversation.externalChatId,
            input.body,
          );
          if (sent) {
            await tx.message.update({
              where: { id: message.id },
              data: {
                externalMessageId: sent.externalMessageId,
                deliveryStatus: "sent",
              },
            });
            deliveryStatus = "sent";
            externalMessageId = sent.externalMessageId;
          } else {
            this.logger.warn(
              JSON.stringify({
                event: "instagram_doctor_reply_send_skipped",
                clinicId,
              }),
            );
            await tx.message.update({
              where: { id: message.id },
              data: { deliveryStatus: "failed" },
            });
            deliveryStatus = "failed";
          }
        } catch (error) {
          this.logger.warn(
            JSON.stringify({
              event: "instagram_doctor_reply_send_failed",
              clinicId,
              errorMessage: sanitizeInstagramLogMessage(error),
            }),
          );
          await tx.message.update({
            where: { id: message.id },
            data: { deliveryStatus: "failed" },
          });
          deliveryStatus = "failed";
        }
      } else if (conversation.channel === "instagram") {
        this.logger.warn(
          JSON.stringify({
            event: "instagram_doctor_reply_window_closed",
            clinicId,
          }),
        );
        await tx.message.update({
          where: { id: message.id },
          data: { deliveryStatus: "failed" },
        });
        deliveryStatus = "failed";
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

      return mapMessage({
        ...message,
        conversationId: id,
        externalMessageId,
        deliveryStatus,
      });
    }).then((saved) => {
      this.style?.scheduleLiveRefresh(clinicId);
      return saved;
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
        conversationId: updated.id,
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

  async handleTelegramWebhook(
    raw: unknown,
    clinicSlug?: string,
  ): Promise<{ accepted: true; duplicate?: boolean }> {
    const event = this.channel.parseWebhook(raw);

    if (event.kind === "business_connection" || event.kind === "start_connect") {
      await this.channels.applyTelegramWebhook(event, clinicSlug);
      return { accepted: true };
    }

    if (event.kind === "business_message" || event.kind === "edited_business_message") {
      return this.ingestTelegramInbound(event.inbound, clinicSlug);
    }

    return { accepted: true };
  }

  async handleInstagramWebhook(raw: unknown): Promise<{ accepted: true; duplicate?: boolean }> {
    const events = parseInstagramWebhook(raw);
    let duplicate = false;
    for (const event of events) {
      if (event.kind === "ignored" || !event.igAccountId) continue;
      const clinicId = await this.instagram?.clinicIdForAccount(event.igAccountId);
      if (!clinicId) continue;
      await this.instagram?.markWebhook(clinicId);
      if (event.kind === "echo") {
        await this.ingestInstagramEcho(clinicId, event);
        continue;
      }
      const result = await this.ingestInstagramInbound(clinicId, event);
      if (result.duplicate) duplicate = true;
    }
    return duplicate ? { accepted: true, duplicate: true } : { accepted: true };
  }

  async handleInstagramInboundMessage(
    clinicId: string,
    event: {
      senderId: string;
      messageId: string;
      text: string;
      displayName?: string | null;
      messages?: Array<{ messageId: string; text: string }>;
    },
  ): Promise<{ accepted: true; duplicate?: boolean }> {
    return this.ingestInstagramInbound(clinicId, event);
  }

  private instagramInboundParts(event: {
    messageId: string;
    text: string;
    messages?: Array<{ messageId: string; text: string }>;
  }): Array<{ messageId: string; text: string }> {
    if (event.messages?.length) {
      return event.messages
        .map((part) => ({ messageId: part.messageId, text: part.text.trim() }))
        .filter((part) => part.messageId && part.text);
    }
    return [{ messageId: event.messageId, text: event.text }];
  }

  private async ingestInstagramInbound(
    clinicId: string,
    event: {
      senderId: string;
      messageId: string;
      text: string;
      displayName?: string | null;
      messages?: Array<{ messageId: string; text: string }>;
    },
  ): Promise<{ accepted: true; duplicate?: boolean }> {
    const channelAllows = Boolean(await this.instagram?.allowsAutomation(clinicId));
    const instagramChannel = await this.features?.isEnabled(clinicId, "instagram_channel");
    const aiInstagram = await this.features?.isEnabled(clinicId, "ai_instagram");
    const skipAutomation = !channelAllows || instagramChannel === false || aiInstagram === false;
    const inboundParts = this.instagramInboundParts(event);
    const prepared = await withClinic(this.prisma, clinicId, async (tx) => {
      const existing = await tx.message.findMany({
        where: {
          clinicId,
          externalMessageId: { in: inboundParts.map((part) => part.messageId) },
        },
        select: { conversationId: true, externalMessageId: true },
      });
      const seen = new Set(
        existing
          .map((row) => row.externalMessageId)
          .filter((id): id is string => Boolean(id)),
      );
      const fresh = inboundParts.filter((part) => !seen.has(part.messageId));
      if (!fresh.length) {
        return {
          duplicate: true as const,
          conversationId: existing[0]?.conversationId ?? "",
          fresh,
        };
      }

      const displayName = event.displayName?.trim() || "Instagram bemor";
      let patient = await tx.patient.findFirst({
        where: {
          clinicId,
          mergedIntoId: null,
          conversations: { some: { clinicId, channel: "instagram", externalChatId: event.senderId } },
        },
      });
      if (!patient) {
        patient = await tx.patient.create({
          data: {
            clinicId,
            fullName: displayName,
            familyRelation: "O'zi",
          },
        });
      }

      let conversation = await tx.conversation.findFirst({
        where: { clinicId, channel: "instagram", externalChatId: event.senderId },
      });
      if (!conversation) {
        conversation = await tx.conversation.create({
          data: {
            clinicId,
            channel: "instagram",
            externalChatId: event.senderId,
            externalUserName: displayName,
            patientId: patient.id,
            status: "ai_active",
            lastMessageAt: new Date(),
          },
        });
      } else if (!conversation.patientId) {
        conversation = await tx.conversation.update({
          where: { id: conversation.id },
          data: { patientId: patient.id },
        });
      }
      return { duplicate: false as const, conversationId: conversation.id, fresh };
    });

    if (prepared.duplicate) return { accepted: true, duplicate: true };

    const combinedText = prepared.fresh.map((part) => part.text).join("\n");
    const lastFresh = prepared.fresh[prepared.fresh.length - 1];
    if (!lastFresh) return { accepted: true, duplicate: true };

    if (prepared.fresh.length > 1) {
      await this.persistInstagramInboundParts({
        clinicId,
        conversationId: prepared.conversationId,
        parts: prepared.fresh,
        displayName: event.displayName?.trim() || "Instagram bemor",
      });
    }

    await this.ingestPatientText({
      clinicId,
      conversationId: prepared.conversationId,
      text: combinedText,
      externalMessageId: lastFresh.messageId,
      externalUserName: event.displayName?.trim() || "Instagram bemor",
      channel: "instagram",
      skipAutomation,
      inboundAlreadyPersisted: prepared.fresh.length > 1,
    });
    return { accepted: true };
  }

  private async persistInstagramInboundParts(params: {
    clinicId: string;
    conversationId: string;
    parts: Array<{ messageId: string; text: string }>;
    displayName: string;
  }): Promise<void> {
    await withClinic(this.prisma, params.clinicId, async (tx) => {
      const now = new Date();
      for (const part of params.parts) {
        const emergency = detectEmergency(part.text);
        await tx.message.create({
          data: {
            clinicId: params.clinicId,
            conversationId: params.conversationId,
            direction: "inbound",
            senderType: "patient",
            body: part.text,
            externalMessageId: part.messageId,
            metadata: emergency.isEmergency ? { emergency: true, reason: emergency.reason } : {},
          },
        });
      }
      await tx.conversation.update({
        where: { id: params.conversationId },
        data: {
          lastPatientMessageAt: now,
          lastMessageAt: now,
          unreadCount: { increment: params.parts.length },
          externalUserName: params.displayName,
        },
      });
    });
  }

  private async ingestInstagramEcho(
    clinicId: string,
    event: { recipientId: string; messageId: string; text: string },
  ): Promise<void> {
    const conversationId = await withClinic(this.prisma, clinicId, async (tx) => {
      const existing = await tx.message.findFirst({
        where: { clinicId, externalMessageId: event.messageId },
      });
      if (existing) return existing.conversationId;
      let conversation = await tx.conversation.findFirst({
        where: { clinicId, channel: "instagram", externalChatId: event.recipientId },
      });
      if (!conversation) {
        conversation = await tx.conversation.create({
          data: {
            clinicId,
            channel: "instagram",
            externalChatId: event.recipientId,
            externalUserName: "Instagram bemor",
            status: "handed_off",
            handoffReason: "Shifokor Instagramda javob yozdi",
            handoffAt: new Date(),
            lastMessageAt: new Date(),
          },
        });
      }
      return conversation.id;
    });

    await this.ingestDoctorText({
      clinicId,
      conversationId,
      text: event.text,
      externalMessageId: event.messageId,
      patientName: "Instagram bemor",
      source: "instagram",
      handoffReason: "Shifokor Instagramda javob yozdi",
    });
    this.style?.scheduleLiveRefresh(clinicId);
  }

  private async ingestTelegramInbound(
    inbound: InboundMessage,
    clinicSlug?: string,
  ): Promise<{ accepted: true; duplicate?: boolean }> {
    const resolved = inbound.businessConnectionId
      ? await this.channels.resolveClinicIdByBusinessConnection(inbound.businessConnectionId)
      : null;
    const clinicId =
      resolved ?? (clinicSlug ? await this.channels.resolveClinicIdBySlug(clinicSlug) : null);
    if (!clinicId) {
      this.logger.warn(JSON.stringify({ event: "telegram_inbound_unresolved" }));
      return { accepted: true };
    }
    const channelAllows = await this.channels.allowsAutomation(
      clinicId,
      inbound.businessConnectionId ?? null,
    );
    const aiTelegram = await this.features?.isEnabled(clinicId, "ai_telegram");
    const skipAutomation = !channelAllows || aiTelegram === false;
    const chatId = inbound.externalChatId ?? inbound.externalUserId;
    const ownerTelegramId = await this.channels.resolveBusinessOwnerTelegramId(
      clinicId,
      inbound.businessConnectionId ?? null,
    );
    const fromDoctor =
      Boolean(ownerTelegramId) &&
      inbound.externalUserId === ownerTelegramId &&
      !inbound.senderBusinessBotId;
    const botEcho = Boolean(inbound.senderBusinessBotId);
    const patientName = fromDoctor
      ? (inbound.chatDisplayName ?? null)
      : (inbound.externalUserName ?? inbound.chatDisplayName ?? null);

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
          externalChatId: chatId,
        },
      });

      if (!conversation) {
        conversation = await tx.conversation.create({
          data: {
            clinicId,
            channel: "telegram_business",
            externalChatId: chatId,
            externalBusinessConnectionId: inbound.businessConnectionId ?? null,
            externalUserName: patientName,
            status: fromDoctor ? "handed_off" : "ai_active",
            lastMessageAt: new Date(),
            ...(fromDoctor
              ? { handoffReason: "Shifokor Telegramda javob yozdi", handoffAt: new Date() }
              : {}),
          },
        });
      }

      return { duplicate: false as const, conversationId: conversation.id };
    });

    if (prepared.duplicate) return { accepted: true, duplicate: true };
    if (botEcho) return { accepted: true };

    if (fromDoctor) {
      await this.ingestDoctorText({
        clinicId,
        conversationId: prepared.conversationId,
        text: inbound.text ?? "",
        externalMessageId: inbound.externalMessageId,
        businessConnectionId: inbound.businessConnectionId ?? null,
        patientName,
      });
      this.style?.scheduleLiveRefresh(clinicId);
      return { accepted: true };
    }

    await this.ingestPatientText({
      clinicId,
      conversationId: prepared.conversationId,
      text: inbound.text ?? "",
      externalMessageId: inbound.externalMessageId,
      externalUserName: patientName,
      channel: "telegram_business",
      businessConnectionId: inbound.businessConnectionId ?? null,
      skipAutomation,
    });

    await withClinic(this.prisma, clinicId, async (tx) => {
      const identity = await tx.channelIdentity?.findFirst({
        where: {
          clinicId,
          externalUserId: inbound.externalUserId,
          channelAccount: { kind: "telegram" },
        },
        select: { patientId: true },
        orderBy: { updatedAt: "desc" },
      });
      if (!identity?.patientId) return;
      const task = await tx.recallTask?.findFirst({
        where: {
          clinicId,
          patientId: identity.patientId,
          status: { in: ["sent", "responded"] },
        },
        orderBy: { lastContactedAt: "desc" },
      });
      if (!task) return;
      const normalized = (inbound.text ?? "").toLowerCase();
      const response = recallResponseKind(normalized);
      await tx.recallTask?.update({
        where: { id: task.id },
        data: { status: "responded", response },
      });
      await tx.recallLog?.create({
        data: {
          clinicId,
          taskId: task.id,
          patientId: identity.patientId,
          eventType: "recall.patient.responded",
          channel: "telegram",
          status: response,
          details: {},
        },
      });
    });

    return { accepted: true };
  }

  private async ingestDoctorText(params: {
    clinicId: string;
    conversationId: string;
    text: string;
    externalMessageId?: string | null;
    businessConnectionId?: string | null;
    patientName?: string | null;
    source?: "telegram_business" | "instagram";
    handoffReason?: string;
  }): Promise<void> {
    await withClinic(this.prisma, params.clinicId, async (tx) => {
      const conversation = await tx.conversation.findFirst({
        where: { id: params.conversationId, clinicId: params.clinicId },
      });
      if (!conversation) throw new NotFoundException();

      if (params.externalMessageId) {
        const dup = await tx.message.findFirst({
          where: { clinicId: params.clinicId, externalMessageId: params.externalMessageId },
        });
        if (dup) return;
      }

      const body = params.text.trim();
      if (!body) return;

      const recentEcho = await tx.message.findFirst({
        where: {
          clinicId: params.clinicId,
          conversationId: conversation.id,
          senderType: { in: ["doctor", "ai"] },
          direction: "outbound",
          body,
          createdAt: { gte: new Date(Date.now() - 15_000) },
        },
        orderBy: { createdAt: "desc" },
      });
      if (recentEcho) {
        if (!recentEcho.externalMessageId && params.externalMessageId) {
          await tx.message.update({
            where: { id: recentEcho.id },
            data: { externalMessageId: params.externalMessageId },
          });
        }
        return;
      }

      const now = new Date();
      await tx.message.create({
        data: {
          clinicId: params.clinicId,
          conversationId: conversation.id,
          direction: "outbound",
          senderType: "doctor",
          body,
          externalMessageId: params.externalMessageId ?? null,
          metadata: { source: params.source ?? "telegram_business" },
        },
      });
      await tx.conversation.update({
        where: { id: conversation.id },
        data: {
          status: "handed_off",
          handoffReason:
            conversation.handoffReason ?? params.handoffReason ?? "Shifokor Telegramda javob yozdi",
          handoffAt: conversation.handoffAt ?? now,
          lastMessageAt: now,
          unreadCount: 0,
          externalUserName: conversation.externalUserName ?? params.patientName ?? null,
          externalBusinessConnectionId:
            params.businessConnectionId ?? conversation.externalBusinessConnectionId,
        },
      });
    });
  }

  private async ingestPatientText(params: {
    clinicId: string;
    conversationId: string;
    text: string;
    externalMessageId?: string | null;
    externalUserName?: string | null;
    channel: "telegram_business" | "demo" | "instagram";
    businessConnectionId?: string | null;
    actorId?: string;
    skipAutomation?: boolean;
    inboundAlreadyPersisted?: boolean;
  }): Promise<void> {
    const saved = await withClinic(this.prisma, params.clinicId, async (tx) => {
      const conversation = await tx.conversation.findFirst({
        where: { id: params.conversationId, clinicId: params.clinicId },
        include: { patient: true },
      });
      if (!conversation) throw new NotFoundException();

      if (!params.inboundAlreadyPersisted && params.externalMessageId) {
        const dup = await tx.message.findFirst({
          where: { clinicId: params.clinicId, externalMessageId: params.externalMessageId },
        });
        if (dup) return null;
      }

      const now = new Date();
      const emergency = detectEmergency(params.text);
      if (!params.inboundAlreadyPersisted) {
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
      }

      return {
        conversation,
        emergency,
        now,
        lastPatientMessageAt: now,
        clinicName: (await tx.clinic.findFirst({ where: { id: params.clinicId } }))?.name ?? "Klinika",
        doctorName:
          (await tx.clinic.findFirst({ where: { id: params.clinicId } }))?.doctorName ?? "Shifokor",
      };
    });

    if (!saved) return;
    if (params.skipAutomation) return;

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
        conversationId: saved.conversation.id,
      });
      return;
    }

    if (saved.conversation.status === "handed_off") {
      return;
    }

    const guard = await withClinic(this.prisma, params.clinicId, async (tx) => {
      const clinic = await tx.clinic.findFirstOrThrow({ where: { id: params.clinicId } });
      const dayStart = startOfClinicDayUtc(saved.now, clinic.timezone || "Asia/Tashkent");
      const monthStart = new Date(dayStart);
      monthStart.setUTCDate(1);
      const [todayRunCount, todayAgg, monthAgg] = await Promise.all([
        tx.aiRun.count({
          where: { clinicId: params.clinicId, createdAt: { gte: dayStart } },
        }),
        tx.aiRun.aggregate({
          where: { clinicId: params.clinicId, createdAt: { gte: dayStart } },
          _sum: { estimatedCostUsd: true, totalTokens: true },
        }),
        tx.aiRun.aggregate({
          where: { clinicId: params.clinicId, createdAt: { gte: monthStart } },
          _sum: { estimatedCostUsd: true },
        }),
      ]);
      return {
        decision: evaluateAiGuard({
          aiEnabled: clinic.aiEnabled,
          dailyAiRunLimit: clinic.dailyAiRunLimit,
          todayRunCount,
          clinicSuspended: clinic.status === "suspended",
          dailyAiUsdLimit: Number(clinic.dailyAiUsdLimit),
          todayCostUsd: Number(todayAgg._sum.estimatedCostUsd ?? 0),
          monthlyAiUsdLimit: Number(clinic.monthlyAiUsdLimit),
          monthCostUsd: Number(monthAgg._sum.estimatedCostUsd ?? 0),
          dailyAiTokenLimit: clinic.dailyAiTokenLimit,
          todayTokens: todayAgg._sum.totalTokens ?? 0,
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
        conversationId: saved.conversation.id,
      });
      return;
    }

    const knownNames = [saved.conversation.patient?.fullName, saved.conversation.externalUserName]
      .map((name) => name?.trim() ?? "")
      .filter((name) => name.length >= 3);
    const language = preferLanguage(params.text);
    const startedAt = Date.now();
    let replyText = "";
    let promptTokens = 0;
    let completionTokens = 0;
    let runStatus: "success" | "error" = "success";
    let errorCode: string | null = null;
    const toolCalls: AiToolCall[] = [];
    const outcome: {
      handoffReason: string | null;
      linkedPatientId: string | null;
      booked: { whenLabel: string; detail: string; appointmentId: string } | null;
    } = {
      handoffReason: null,
      linkedPatientId: null,
      booked: null,
    };

    try {
      const context = await withClinic(this.prisma, params.clinicId, async (tx) => {
        const clinic = await tx.clinic.findFirstOrThrow({ where: { id: params.clinicId } });
        const [services, hours, history, styleRow] = await Promise.all([
          tx.service.findMany({
            where: { clinicId: params.clinicId, isActive: true },
            orderBy: { sortOrder: "asc" },
          }),
          tx.workingHours.findMany({
            where: { clinicId: params.clinicId },
            orderBy: { weekday: "asc" },
          }),
          tx.message.findMany({
            where: { clinicId: params.clinicId, conversationId: saved.conversation.id },
            orderBy: { createdAt: "desc" },
            take: 16,
            select: { senderType: true, body: true },
          }),
          tx.clinicStyleProfile.findUnique({ where: { clinicId: params.clinicId } }),
        ]);
        return { clinic, services, hours, history: history.reverse(), styleRow };
      });

      const maskedHistory = buildMaskedHistoryContents(context.history, knownNames);
      const contents =
        maskedHistory.contents.length > 0
          ? maskedHistory.contents
          : [
              {
                role: "user" as const,
                parts: [{ text: maskPii(params.text, knownNames).masked }],
              },
            ];
      const styleProfile = context.styleRow
        ? parseStyleProfile(context.styleRow.profileJson)
        : null;
      const systemPrompt = buildDentalAdminSystemPrompt({
        clinicName: context.clinic.name,
        doctorName: context.clinic.doctorName,
        address: context.clinic.address,
        timezone: context.clinic.timezone || "Asia/Tashkent",
        now: saved.now,
        within24h: within24h(saved.lastPatientMessageAt, saved.now),
        services: context.services.map((service) => ({
          id: service.id,
          name: service.name,
          durationMinutes: service.durationMinutes,
          priceUzs: service.priceUzs,
        })),
        workingHours: context.hours.map((day) => ({
          weekday: day.weekday,
          isOpen: day.isOpen,
          startTime: day.startTime,
          endTime: day.endTime,
          breaks: workingHoursBreaks(day.breaks),
        })),
        style:
          context.styleRow && styleProfile
            ? {
                enabled: context.styleRow.enabled,
                customNotes: context.styleRow.customNotes,
                profile: styleProfile,
              }
            : null,
      });

      const loop = await runToolCallingLoop({
        provider: this.llm,
        systemPrompt,
        contents,
        language,
        executeTools: async (calls) => {
          const results: ToolFunctionResponse[] = [];
          for (const call of calls) {
            const toolResult = await this.executeTool(
              params.clinicId,
              saved.conversation.id,
              unmaskToolCall(call, maskedHistory.tokens),
            );
            if (toolResult.handoff) {
              outcome.handoffReason = toolResult.handoffReason ?? "AI shifokorga uzatdi";
            }
            if (toolResult.patientId) outcome.linkedPatientId = toolResult.patientId;
            if (toolResult.booking) outcome.booked = toolResult.booking;
            results.push({
              name: call.name,
              ...(call.id ? { id: call.id } : {}),
              response: toolResult.response,
            });
          }
          return results;
        },
      });
      replyText = loop.text;
      promptTokens = loop.inputTokens;
      completionTokens = loop.outputTokens;
      toolCalls.push(...loop.toolCalls);
    } catch (error) {
      runStatus = "error";
      errorCode = error instanceof Error ? error.message.slice(0, 120) : "LLM_ERROR";
      replyText =
        language === "ru"
          ? "Техническая ошибка. Подключаю врача."
          : "Texnik xato. Shifokorga ulayman.";
      outcome.handoffReason = "AI xatosi";
    }

    replyText = sanitizePatientReply(replyText);

    const latencyMs = Date.now() - startedAt;
    const totalTokens = promptTokens + completionTokens;
    const estimatedCostUsd = estimateCostUsd({
      provider: this.llm.provider,
      promptTokens,
      completionTokens,
    });

    let outboundMessageId: string | null = null;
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
      outboundMessageId = await this.persistAiReply(
        tx,
        params.clinicId,
        saved.conversation.id,
        replyText,
        {
          toolCalls: toolCalls.map((c) => c.name),
        },
        params.channel === "demo" ? "sent" : "pending",
      );
      await tx.conversation.update({
        where: { id: saved.conversation.id },
        data: {
          ...(outcome.handoffReason
            ? {
                status: "handed_off" as const,
                handoffReason: outcome.handoffReason,
                handoffAt: new Date(),
              }
            : {}),
          ...(outcome.linkedPatientId ? { patientId: outcome.linkedPatientId } : {}),
        },
      });
    });

    if (outcome.booked) {
      await this.notifications.enqueueDoctorAlert({
        clinicId: params.clinicId,
        eventType: "NEW_AI_BOOKING",
        patientLabel,
        whenLabel: outcome.booked.whenLabel,
        detail: outcome.booked.detail,
        appointmentId: outcome.booked.appointmentId,
        conversationId: saved.conversation.id,
      });
    }
    if (outcome.handoffReason) {
      await this.notifications.enqueueDoctorAlert({
        clinicId: params.clinicId,
        eventType: "HANDOFF_REQUESTED",
        patientLabel,
        detail: outcome.handoffReason,
        conversationId: saved.conversation.id,
      });
    }

    const windowOpen = within24h(saved.lastPatientMessageAt, saved.now);

    if (params.channel === "telegram_business" && saved.conversation.externalChatId) {
      if (!windowOpen) {
        this.logger.warn(
          JSON.stringify({
            event: "telegram_ai_reply_window_closed",
            clinicId: params.clinicId,
          }),
        );
        await this.markOutboundDelivery(params.clinicId, outboundMessageId, "failed");
      } else {
        try {
          const sent = await this.channel.sendText({
            chatId: saved.conversation.externalChatId,
            text: replyText,
            businessConnectionId:
              params.businessConnectionId ?? saved.conversation.externalBusinessConnectionId,
          });
          await this.markOutboundDelivery(
            params.clinicId,
            outboundMessageId,
            "sent",
            sent.externalMessageId,
          );
        } catch (error) {
          this.logger.warn(
            JSON.stringify({
              event: "telegram_ai_reply_send_failed",
              clinicId: params.clinicId,
              errorMessage: sanitizeChannelError(error),
            }),
          );
          await this.markOutboundDelivery(params.clinicId, outboundMessageId, "failed");
        }
      }
    }

    if (params.channel === "instagram" && saved.conversation.externalChatId) {
      if (!windowOpen) {
        this.logger.warn(
          JSON.stringify({
            event: "instagram_ai_reply_window_closed",
            clinicId: params.clinicId,
          }),
        );
        await this.markOutboundDelivery(params.clinicId, outboundMessageId, "failed");
      } else {
        try {
          const sent = await this.instagram?.sendText(
            params.clinicId,
            saved.conversation.externalChatId,
            replyText,
          );
          if (!sent) {
            this.logger.warn(
              JSON.stringify({
                event: "instagram_ai_reply_send_skipped",
                clinicId: params.clinicId,
              }),
            );
            await this.markOutboundDelivery(params.clinicId, outboundMessageId, "failed");
          } else {
            await this.markOutboundDelivery(
              params.clinicId,
              outboundMessageId,
              "sent",
              sent.externalMessageId,
            );
          }
        } catch (error) {
          this.logger.error(
            JSON.stringify({
              event: "instagram_ai_reply_send_failed",
              clinicId: params.clinicId,
              errorMessage: sanitizeInstagramLogMessage(error),
            }),
          );
          await this.markOutboundDelivery(params.clinicId, outboundMessageId, "failed");
        }
      }
    }
  }

  private async markOutboundDelivery(
    clinicId: string,
    messageId: string | null,
    deliveryStatus: "sent" | "failed",
    externalMessageId?: string,
  ): Promise<void> {
    if (!messageId) return;
    await withClinic(this.prisma, clinicId, async (tx) => {
      await tx.message.update({
        where: { id: messageId },
        data: {
          deliveryStatus,
          ...(externalMessageId ? { externalMessageId } : {}),
        },
      });
    });
  }

  private async persistAiReply(
    tx: ClinicTransaction,
    clinicId: string,
    conversationId: string,
    body: string,
    metadata: Record<string, string | boolean | string[] | number | null>,
    deliveryStatus: "pending" | "sent" | "failed" = "sent",
  ): Promise<string | null> {
    const now = new Date();
    const row = await tx.message.create({
      data: {
        clinicId,
        conversationId,
        direction: "outbound",
        senderType: "ai",
        body,
        metadata,
        deliveryStatus,
      },
    });
    await tx.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: now },
    });
    return row.id ?? null;
  }

  private async executeTool(
    clinicId: string,
    conversationId: string,
    call: AiToolCall,
  ): Promise<{
    response: Record<string, unknown>;
    handoff?: boolean;
    handoffReason?: string;
    patientId?: string;
    booking?: { whenLabel: string; detail: string; appointmentId: string };
  }> {
    if (call.name === "handoff_to_doctor") {
      const reason = String(call.arguments["reason"] ?? "AI handoff");
      return {
        handoff: true,
        handoffReason: reason,
        response: { handedOff: true, reason },
      };
    }

    if (call.name === "get_clinic_services") {
      const services = await withClinic(this.prisma, clinicId, (tx) =>
        tx.service.findMany({
          where: { clinicId, isActive: true },
          orderBy: { sortOrder: "asc" },
        }),
      );
      return {
        response: {
          services: services.map((service) => ({
            id: service.id,
            name: service.name,
            durationMinutes: service.durationMinutes,
            priceUzs: service.priceUzs,
          })),
        },
      };
    }

    if (call.name === "check_available_slots") {
      const date = String(call.arguments["date"] ?? "");
      const serviceId = String(call.arguments["serviceId"] ?? "");
      if (!date || !serviceId) {
        return { response: { ok: false, error: "date and serviceId are required" } };
      }
      try {
        const slots = await this.appointments.slots(clinicId, { date, serviceId });
        return {
          response: {
            ok: true,
            date: slots.date,
            serviceId: slots.serviceId,
            durationMinutes: slots.durationMinutes,
            slots: slots.slots.slice(0, 8).map((slot) => ({
              startAt: slot.startAt,
              endAt: slot.endAt,
              localTime: tashkentHm(slot.startAt),
            })),
          },
        };
      } catch {
        return { response: { ok: false, error: "service or date was not found" } };
      }
    }

    if (call.name === "book_appointment") {
      const patientName = String(call.arguments["patientName"] ?? "").trim();
      const phoneRaw = String(call.arguments["phone"] ?? "").trim();
      const serviceId = String(call.arguments["serviceId"] ?? "");
      const startsAt = String(call.arguments["startsAt"] ?? "");
      if (
        !patientName ||
        patientName.startsWith("[") ||
        !phoneRaw ||
        phoneRaw.startsWith("[") ||
        !serviceId ||
        !startsAt
      ) {
        return {
          response: {
            ok: false,
            error: "patientName, phone, serviceId and startsAt are required",
          },
        };
      }

      const parsedPhone = normalizeAiBookingPhone(phoneRaw);
      if (!parsedPhone.ok) {
        return { response: { ok: false, error: parsedPhone.error } };
      }
      const phone = parsedPhone.phone;

      const selected = await withClinic(this.prisma, clinicId, async (tx) => {
        const rows = await tx.patient.findMany({
          where: { clinicId, phoneE164: phone, mergedIntoId: null },
        });
        return selectPatientByPhoneAndName(rows, { phoneE164: phone, patientName });
      });
      if (selected.kind === "ambiguous") {
        return {
          response: {
            ok: false,
            error: "Several patients share this phone. Ask for the patient's full name.",
          },
        };
      }
      const patient =
        selected.kind === "match"
          ? selected.patient
          : await withClinic(this.prisma, clinicId, (tx) =>
              tx.patient.create({
                data: {
                  clinicId,
                  fullName: patientName,
                  phoneE164: phone,
                  familyRelation: "O'zi",
                },
              }),
            );

      const conversation = await withClinic(this.prisma, clinicId, (tx) =>
        tx.conversation.findFirst({
          where: { id: conversationId, clinicId },
          select: { channel: true },
        }),
      );
      const source = bookingSourceForChannel(conversation?.channel ?? "telegram_business");

      try {
        const appt = await this.appointments.create(
          clinicId,
          "ai",
          {
            patientId: patient.id,
            serviceId,
            startAt: startsAt,
            notes: "AI (Telegram/Instagram/demo) orqali yozildi",
            source,
          },
          { actorType: "ai", enforceAvailableSlot: true },
        );
        await withClinic(this.prisma, clinicId, (tx) =>
          tx.conversation.update({
            where: { id: conversationId },
            data: { patientId: patient.id },
          }),
        );
        return {
          patientId: patient.id,
          response: {
            ok: true,
            appointmentId: appt.id,
            startAt: appt.startAt,
            localTime: tashkentHm(appt.startAt),
            serviceName: appt.serviceName ?? null,
          },
          booking: {
            whenLabel: appt.startAt,
            detail: appt.serviceName ?? "Qabul",
            appointmentId: appt.id,
          },
        };
      } catch (error) {
        if (error instanceof ConflictException) {
          return { response: { ok: false, error: "SLOT_CONFLICT" } };
        }
        if (error instanceof BadRequestException) {
          const body = error.getResponse();
          const payload =
            typeof body === "object" && body !== null
              ? (body as { code?: string; message?: string; slots?: unknown })
              : { message: String(body) };
          return {
            response: {
              ok: false,
              error: payload.code ?? "SLOT_UNAVAILABLE",
              message:
                payload.message ??
                "Bu vaqt bo'sh emas. Iltimos, check_available_slots orqali bo'sh vaqtlarni qayta oling.",
              slots: Array.isArray(payload.slots) ? payload.slots : [],
            },
          };
        }
        throw error;
      }
    }

    if (call.name === "cancel_appointment") {
      const appointmentId = String(call.arguments["appointmentId"] ?? "");
      const reason = String(call.arguments["reason"] ?? "AI bekor qildi");
      if (!appointmentId) return { response: { ok: false, error: "appointmentId is required" } };
      const conversation = await withClinic(this.prisma, clinicId, (tx) =>
        tx.conversation.findFirst({
          where: { id: conversationId, clinicId },
          select: { patientId: true },
        }),
      );
      if (!conversation?.patientId) {
        return {
          response: {
            ok: false,
            error: "CANCEL_NOT_OWNED",
            message: "Faqat shu suhbatdagi bemorning qabulini bekor qilish mumkin.",
          },
        };
      }
      try {
        await this.appointments.updateStatus(
          clinicId,
          "ai",
          appointmentId,
          {
            status: "bekor",
            cancelledReason: reason,
          },
          { actorType: "ai", patientId: conversation.patientId },
        );
        return { response: { ok: true, appointmentId } };
      } catch {
        return {
          response: {
            ok: false,
            error: "CANCEL_NOT_OWNED",
            message: "Faqat shu suhbatdagi bemorning qabulini bekor qilish mumkin.",
          },
        };
      }
    }

    return { response: { ok: false, error: "unknown tool" } };
  }
}
