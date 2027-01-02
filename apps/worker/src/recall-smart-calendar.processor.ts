import { InjectQueue, Processor, WorkerHost } from "@nestjs/bullmq";
import { Inject, type OnModuleInit } from "@nestjs/common";
import type { Queue } from "bullmq";
import { isFeatureEnabled, withClinic, type ClinicTransaction, type PrismaClient } from "@shifoai/db";
import { featureTariffDefault, type ClinicPlan } from "@shifoai/schemas";
import type { Job } from "bullmq";
import { createHash, randomBytes } from "node:crypto";
import { PRISMA } from "./prisma.js";
import { QUEUE_NAMES } from "./queues.js";

export interface RecallSmartCalendarJobData {
  clinicId: string;
}

interface OfferDelivery {
  offerId: string;
  patientId: string;
  recipientId: string;
  businessConnectionId: string;
  text: string;
}

interface RecallDelivery {
  taskId: string;
  patientId: string;
  recipientId: string;
  businessConnectionId: string;
  text: string;
}

function channelsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function tashkentParts(date: Date): { weekday: number; hm: string } {
  const weekdayName = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tashkent",
    weekday: "short",
  }).format(date);
  const weekdayMap: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  const hm = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tashkent",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
  return { weekday: weekdayMap[weekdayName] ?? 1, hm };
}

function intervalsOverlap(startA: number, endA: number, startB: number, endB: number): boolean {
  return startA < endB && startB < endA;
}

function matchesPreferences(
  entry: {
    preferredDays: unknown;
    preferredTimeFrom: string;
    preferredTimeTo: string;
    serviceId: string | null;
  },
  slotStart: Date,
  serviceId: string | null | undefined,
): boolean {
  if (entry.serviceId && serviceId && entry.serviceId !== serviceId) return false;
  const days = Array.isArray(entry.preferredDays)
    ? entry.preferredDays.filter((day): day is number => typeof day === "number")
    : [];
  const parts = tashkentParts(slotStart);
  if (days.length > 0 && !days.includes(parts.weekday)) return false;
  return parts.hm >= entry.preferredTimeFrom && parts.hm <= entry.preferredTimeTo;
}

@Processor(QUEUE_NAMES.reminders, { concurrency: 2 })
export class RecallSmartCalendarProcessor extends WorkerHost implements OnModuleInit {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @InjectQueue(QUEUE_NAMES.reminders) private readonly queue: Queue,
    @InjectQueue(QUEUE_NAMES.channelOutbound) private readonly channelQueue: Queue,
  ) {
    super();
  }

  async onModuleInit(): Promise<void> {
    await this.queue.upsertJobScheduler(
      "recall-smart-calendar-sweep",
      { pattern: "*/5 * * * *" },
      {
        name: "recall-smart-calendar-sweep",
        data: { clinicId: "*" },
        opts: {
          attempts: 5,
          backoff: { type: "exponential", delay: 2_000 },
          removeOnComplete: 200,
          removeOnFail: 500,
        },
      },
    );
  }

  async process(job: Job<RecallSmartCalendarJobData>): Promise<void> {
    const clinicId = job.data.clinicId;
    if (!clinicId) throw new Error("clinicId is required");
    if (clinicId === "*") {
      const clinics = await this.prisma.$queryRaw<Array<{ clinic_id: string }>>`
        SELECT clinic_id FROM list_clinic_ids()
      `;
      for (const clinic of clinics) {
        await this.processClinic(clinic.clinic_id);
      }
      return;
    }
    await this.processClinic(clinicId);
  }

  private async processClinic(clinicId: string): Promise<void> {
    const recallOn = await isFeatureEnabled(this.prisma, clinicId, "recall", (plan) =>
      featureTariffDefault("recall", plan as ClinicPlan),
    );
    const smartOn = await isFeatureEnabled(this.prisma, clinicId, "smart_calendar", (plan) =>
      featureTariffDefault("smart_calendar", plan as ClinicPlan),
    );
    if (!recallOn && !smartOn) {
      return;
    }
    const deliveries = await withClinic(this.prisma, clinicId, async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${clinicId}))`;
      const now = new Date();
      const clinic = await tx.clinic.findFirst({
        where: { id: clinicId },
        select: { slotBufferMinutes: true },
      });
      const bufferMinutes = clinic?.slotBufferMinutes ?? 5;
      const offerDeliveries: OfferDelivery[] = [];
      const recallDeliveries: RecallDelivery[] = [];

      const outboxEvents = await tx.outboxEvent.findMany({
        where: { clinicId, type: "slot.available", publishedAt: null },
        orderBy: { createdAt: "asc" },
        take: 100,
      });
      for (const event of outboxEvents) {
        const payload = event.payload as {
          appointmentId?: string;
          slotStart?: string;
          slotEnd?: string;
          serviceId?: string | null;
          reason?: string;
        };
        if (!payload.slotStart || !payload.slotEnd) {
          await tx.outboxEvent.update({ where: { id: event.id }, data: { publishedAt: now } });
          continue;
        }
        const slotStart = new Date(payload.slotStart);
        const slotEnd = new Date(payload.slotEnd);
        if (Number.isNaN(slotStart.getTime()) || Number.isNaN(slotEnd.getTime()) || slotStart >= slotEnd) {
          await tx.outboxEvent.update({ where: { id: event.id }, data: { publishedAt: now } });
          continue;
        }
        const candidates = await tx.waitlistEntry.findMany({
          where: {
            clinicId,
            status: { in: ["waiting", "eligible"] },
            availableFrom: { lte: slotStart },
            availableUntil: { gte: slotEnd },
            durationMinutes: { lte: Math.max(1, Math.round((slotEnd.getTime() - slotStart.getTime()) / 60_000)) },
            patient: { mergedIntoId: null },
          },
          include: { patient: { select: { id: true, fullName: true } } },
          orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
          take: 20,
        });
        const candidate = await this.pickCandidate(tx, candidates, slotStart, payload.serviceId);
        if (!candidate) {
          await tx.outboxEvent.update({ where: { id: event.id }, data: { publishedAt: now } });
          continue;
        }
        if (await this.slotTaken(tx, clinicId, slotStart, slotEnd, bufferMinutes)) {
          await tx.outboxEvent.update({ where: { id: event.id }, data: { publishedAt: now } });
          continue;
        }
        const rawToken = randomBytes(32).toString("base64url");
        const expiresAt = new Date(now.getTime() + 60 * 60_000);
        const idempotencyKey = `slot-offer:${event.id}:${candidate.id}`;
        const existingOffer = await tx.slotOffer.findUnique({ where: { idempotencyKey } });
        if (existingOffer) {
          await tx.outboxEvent.update({ where: { id: event.id }, data: { publishedAt: now } });
          continue;
        }
        const offer = await tx.slotOffer.create({
          data: {
            clinicId,
            patientId: candidate.patientId,
            waitlistEntryId: candidate.id,
            slotStart,
            slotEnd,
            tokenHash: createHash("sha256").update(rawToken).digest("hex"),
            channel: candidate.channel,
            status: "offered",
            expiresAt,
            idempotencyKey,
          },
        });
        await tx.appointmentHold.create({
          data: {
            clinicId,
            slotStart,
            slotEnd,
            offerId: offer.id,
            expiresAt,
            status: "active",
          },
        });
        await tx.waitlistEntry.update({
          where: { id: candidate.id },
          data: { status: "offered" },
        });
        await tx.bookingLog.create({
          data: {
            clinicId,
            patientId: candidate.patientId,
            offerId: offer.id,
            eventType: "slot.offer.created",
            details: {},
          },
        });
        const delivery = await this.offerDeliveryTarget(tx, clinicId, candidate, offer.id, rawToken, slotStart, slotEnd);
        if (delivery) {
          offerDeliveries.push(delivery);
        } else {
          await tx.slotOffer.update({
            where: { id: offer.id },
            data: { status: "cancelled", respondedAt: now },
          });
          await tx.appointmentHold.updateMany({
            where: { clinicId, offerId: offer.id, status: "active" },
            data: { status: "released" },
          });
          await tx.waitlistEntry.update({
            where: { id: candidate.id },
            data: { status: "waiting" },
          });
        }
        await tx.outboxEvent.update({ where: { id: event.id }, data: { publishedAt: now } });
      }

      const expiredOffers = await tx.slotOffer.findMany({
        where: { clinicId, status: "offered", expiresAt: { lte: now } },
        select: { id: true, waitlistEntryId: true },
      });
      if (expiredOffers.length > 0) {
        await tx.slotOffer.updateMany({
          where: { id: { in: expiredOffers.map((offer) => offer.id) } },
          data: { status: "expired", respondedAt: now },
        });
        await tx.appointmentHold.updateMany({
          where: {
            clinicId,
            offerId: { in: expiredOffers.map((offer) => offer.id) },
            status: "active",
          },
          data: { status: "expired" },
        });
        await tx.waitlistEntry.updateMany({
          where: { id: { in: expiredOffers.map((offer) => offer.waitlistEntryId) }, status: "offered" },
          data: { status: "waiting" },
        });
      }

      const dueTasks = await tx.recallTask.findMany({
        where: {
          clinicId,
          scheduledAt: { lte: now },
          OR: [
            { status: { in: ["pending", "approved"] } },
            { status: "failed", nextRetryAt: { lte: now } },
          ],
        },
        include: { patient: { select: { id: true, fullName: true, mergedIntoId: true } } },
        take: 100,
        orderBy: { scheduledAt: "asc" },
      });
      for (const task of dueTasks) {
        if (task.patient.mergedIntoId) {
          await tx.recallTask.update({ where: { id: task.id }, data: { status: "skipped" } });
          continue;
        }
        const rule = await tx.recallRule.findUnique({
          where: { clinicId_reason: { clinicId, reason: task.reason } },
        });
        if (!rule?.enabled) {
          await tx.recallTask.update({ where: { id: task.id }, data: { status: "skipped" } });
          continue;
        }
        const preference = await tx.patientContactPreference.findUnique({
          where: { patientId: task.patientId },
        });
        const consented = Boolean(
          preference &&
            preference.consentRecall === true &&
            !preference.optedOutAt &&
            channelsOf(preference.allowedChannels).includes("telegram"),
        );
        if (!consented || task.attemptCount >= rule.maxAttempts) {
          await tx.recallTask.update({
            where: { id: task.id },
            data: { status: consented ? "skipped" : "opted_out" },
          });
          continue;
        }
        const parts = tashkentParts(now);
        if (parts.hm < rule.allowedTimeFrom || parts.hm > rule.allowedTimeTo) continue;
        if (rule.approvalMode === "manual") {
          if (task.status === "pending") {
            await tx.recallTask.update({
              where: { id: task.id },
              data: { status: "awaiting_approval" },
            });
          }
          continue;
        }
        if (task.deliveryStatus === "sending") continue;
        const identity = await tx.channelIdentity.findFirst({
          where: { clinicId, patientId: task.patientId, channelAccount: { kind: "telegram" } },
          orderBy: { updatedAt: "desc" },
        });
        const connection = await tx.channelConnection.findFirst({
          where: { clinicId, channel: "telegram_business", status: "active" },
          orderBy: { updatedAt: "desc" },
        });
        if (!identity || !connection?.businessConnectionId) {
          await tx.recallTask.update({
            where: { id: task.id },
            data: {
              status: "failed",
              deliveryStatus: "failed",
              deliveryError: "channel_identity_missing",
              nextRetryAt: new Date(now.getTime() + 15 * 60_000),
            },
          });
          continue;
        }
        const claimed = await tx.recallTask.updateMany({
          where: { id: task.id, clinicId, deliveryStatus: { not: "sending" } },
          data: { status: "approved", deliveryStatus: "sending" },
        });
        if (claimed.count !== 1) continue;
        const firstName = task.patient.fullName.trim().split(/\s+/)[0] ?? "Assalomu alaykum";
        recallDeliveries.push({
          taskId: task.id,
          patientId: task.patientId,
          recipientId: identity.externalUserId,
          businessConnectionId: connection.businessConnectionId,
          text:
            task.messagePreview?.trim() ||
            `Assalomu alaykum, ${firstName}. Sizning shifokor belgilagan nazorat vaqtiga eslatib qo'ymoqchi edik. Qulay bo'lsa, bo'sh vaqtlarni yuborishimiz mumkin.`,
        });
      }

      return {
        offerDeliveries: smartOn ? offerDeliveries : [],
        recallDeliveries: recallOn ? recallDeliveries : [],
      };
    });

    for (const delivery of deliveries.offerDeliveries) {
      try {
        await this.channelQueue.add(
          "telegram-offer",
          {
            channel: "telegram",
            clinicId,
            recipientId: delivery.recipientId,
            text: delivery.text,
            businessConnectionId: delivery.businessConnectionId,
            offerId: delivery.offerId,
          },
          {
            jobId: `slot-offer-${delivery.offerId}`,
            attempts: 5,
            backoff: { type: "exponential", delay: 2_000 },
            removeOnComplete: 200,
            removeOnFail: 500,
          },
        );
      } catch {
        await withClinic(this.prisma, clinicId, async (tx) => {
          await tx.slotOffer.updateMany({
            where: { id: delivery.offerId, clinicId, status: "offered" },
            data: { status: "cancelled", respondedAt: new Date() },
          });
          await tx.appointmentHold.updateMany({
            where: { clinicId, offerId: delivery.offerId, status: "active" },
            data: { status: "released" },
          });
        });
      }
    }

    for (const delivery of deliveries.recallDeliveries) {
      try {
        await this.channelQueue.add(
          "telegram-recall",
          {
            channel: "telegram",
            clinicId,
            recipientId: delivery.recipientId,
            text: delivery.text,
            businessConnectionId: delivery.businessConnectionId,
            recallTaskId: delivery.taskId,
          },
          {
            jobId: `recall-send-${delivery.taskId}-${Date.now()}`,
            attempts: 5,
            backoff: { type: "exponential", delay: 2_000 },
            removeOnComplete: 200,
            removeOnFail: 500,
          },
        );
      } catch {
        await withClinic(this.prisma, clinicId, async (tx) => {
          await tx.recallTask.updateMany({
            where: { id: delivery.taskId, clinicId, deliveryStatus: "sending" },
            data: {
              status: "failed",
              deliveryStatus: "failed",
              deliveryError: "queue_publish_failed",
              nextRetryAt: new Date(Date.now() + 15 * 60_000),
            },
          });
        });
      }
    }
  }

  private async pickCandidate(
    tx: ClinicTransaction,
    candidates: Array<{
      id: string;
      patientId: string;
      serviceId: string | null;
      preferredDays: unknown;
      preferredTimeFrom: string;
      preferredTimeTo: string;
      channel: string;
      patient: { fullName: string };
    }>,
    slotStart: Date,
    serviceId: string | null | undefined,
  ) {
    for (const candidate of candidates) {
      if (!matchesPreferences(candidate, slotStart, serviceId)) continue;
      const preference = await tx.patientContactPreference.findUnique({ where: { patientId: candidate.patientId } });
      const consented = Boolean(
        preference &&
          preference.consentSmartFill === true &&
          !preference.optedOutAt &&
          channelsOf(preference.allowedChannels).includes(candidate.channel),
      );
      if (consented) return candidate;
    }
    return null;
  }

  private async slotTaken(
    tx: ClinicTransaction,
    clinicId: string,
    slotStart: Date,
    slotEnd: Date,
    bufferMinutes: number,
  ): Promise<boolean> {
    const blockEnd = slotEnd.getTime() + bufferMinutes * 60_000;
    const appointments = await tx.appointment.findMany({
      where: { clinicId, status: { in: ["scheduled", "confirmed", "completed"] } },
      select: { startsAt: true, endsAt: true, bufferMinutes: true },
    });
    if (
      appointments.some((row) => {
        const otherEnd = (row.endsAt?.getTime() ?? row.startsAt.getTime()) + (row.bufferMinutes ?? bufferMinutes) * 60_000;
        return intervalsOverlap(slotStart.getTime(), blockEnd, row.startsAt.getTime(), otherEnd);
      })
    ) {
      return true;
    }
    const holds = await tx.appointmentHold.findMany({
      where: { clinicId, status: "active", expiresAt: { gt: new Date() } },
      select: { slotStart: true, slotEnd: true },
    });
    return holds.some((hold) =>
      intervalsOverlap(
        slotStart.getTime(),
        blockEnd,
        hold.slotStart.getTime(),
        hold.slotEnd.getTime() + bufferMinutes * 60_000,
      ),
    );
  }

  private async offerDeliveryTarget(
    tx: ClinicTransaction,
    clinicId: string,
    candidate: { patientId: string; channel: string; patient: { fullName: string } },
    offerId: string,
    rawToken: string,
    slotStart: Date,
    slotEnd: Date,
  ): Promise<OfferDelivery | null> {
    if (candidate.channel !== "telegram") return null;
    const identity = await tx.channelIdentity.findFirst({
      where: { clinicId, patientId: candidate.patientId, channelAccount: { kind: "telegram" } },
      orderBy: { updatedAt: "desc" },
    });
    const connection = await tx.channelConnection.findFirst({
      where: { clinicId, channel: "telegram_business", status: "active" },
      orderBy: { updatedAt: "desc" },
    });
    const origin = process.env["WEB_ORIGIN"]?.trim().replace(/\/$/, "") ?? "";
    if (!identity || !connection?.businessConnectionId || !origin) return null;
    const link = `${origin}/offer?clinic=${encodeURIComponent(clinicId)}#${encodeURIComponent(rawToken)}`;
    const firstName = candidate.patient.fullName.trim().split(/\s+/)[0] ?? "Aziz";
    return {
      offerId,
      patientId: candidate.patientId,
      recipientId: identity.externalUserId,
      businessConnectionId: connection.businessConnectionId,
      text:
        `Assalomu alaykum, ${firstName}. ` +
        `Sizga ${slotStart.toISOString()} va ${slotEnd.toISOString()} oralig'ida bo'sh qabul vaqti taklif qilindi. ` +
        `Javob berish: ${link}`,
    };
  }
}
