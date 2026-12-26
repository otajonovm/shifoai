import { InjectQueue, Processor, WorkerHost } from "@nestjs/bullmq";
import { Inject, type OnModuleInit } from "@nestjs/common";
import type { Queue } from "bullmq";
import { withClinic, type PrismaClient } from "@shifoai/db";
import type { Job } from "bullmq";
import { createHash, randomBytes } from "node:crypto";
import { PRISMA } from "./prisma.js";
import { QUEUE_NAMES } from "./queues.js";

export interface RecallSmartCalendarJobData {
  clinicId: string;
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
      const clinics = await this.prisma.clinic.findMany({
        select: { id: true },
      });
      for (const clinic of clinics) {
        await this.processClinic(clinic.id);
      }
      return;
    }
    await this.processClinic(clinicId);
  }

  private async processClinic(clinicId: string): Promise<void> {
    await withClinic(this.prisma, clinicId, async (tx) => {
      const now = new Date();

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
        const candidate = await tx.waitlistEntry.findFirst({
          where: {
            clinicId,
            status: { in: ["waiting", "eligible"] },
            ...(payload.serviceId ? { serviceId: payload.serviceId } : {}),
            availableFrom: { lte: slotStart },
            availableUntil: { gte: slotEnd },
            durationMinutes: { lte: Math.max(1, Math.round((slotEnd.getTime() - slotStart.getTime()) / 60_000)) },
          },
          include: { patient: { select: { id: true, fullName: true } } },
          orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
        });
        if (!candidate) {
          await tx.outboxEvent.update({ where: { id: event.id }, data: { publishedAt: now } });
          continue;
        }
        const activeConflict = await tx.appointment.findMany({
          where: {
            clinicId,
            status: { in: ["scheduled", "confirmed", "completed"] },
            startsAt: { lt: slotEnd },
            OR: [
              { endsAt: { gt: slotStart } },
              { endsAt: null, startsAt: { gte: slotStart, lt: slotEnd } },
            ],
          },
          select: { id: true },
        });
        const activeHold = await tx.appointmentHold.findFirst({
          where: {
            clinicId,
            status: "active",
            expiresAt: { gt: now },
            slotStart: { lt: slotEnd },
            slotEnd: { gt: slotStart },
          },
          select: { id: true },
        });
        if (activeConflict.length > 0 || activeHold) {
          await tx.outboxEvent.update({ where: { id: event.id }, data: { publishedAt: now } });
          continue;
        }
        const rawToken = randomBytes(32).toString("base64url");
        const expiresAt = new Date(now.getTime() + 60 * 60_000);
        const idempotencyKey = `slot-offer:${event.id}:${candidate.id}`;
        const offer = await tx.slotOffer.upsert({
          where: { idempotencyKey },
          create: {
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
          update: {},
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
            eventType: "slot.offer.sent",
            details: {},
          },
        });
        const identity = await tx.channelIdentity.findFirst({
          where: { clinicId, patientId: candidate.patientId },
          orderBy: { updatedAt: "desc" },
        });
        if (identity && candidate.channel === "telegram") {
          const connection = await tx.channelConnection.findFirst({
            where: { clinicId, channel: "telegram_business", status: "active" },
            orderBy: { updatedAt: "desc" },
          });
          if (connection?.businessConnectionId) {
            const origin =
              process.env["WEB_ORIGIN"]?.trim().replace(/\/$/, "") ??
              process.env["NEXT_PUBLIC_API_URL"]?.trim().replace(/\/$/, "") ??
              "";
            const link = origin
              ? `${origin}/offer/${encodeURIComponent(rawToken)}?clinic=${encodeURIComponent(clinicId)}`
              : null;
            const firstName = candidate.patient.fullName.trim().split(/\s+/)[0] ?? "Aziz";
            const text =
              `Assalomu alaykum, ${firstName}. ` +
              `Sizga ${slotStart.toISOString()} va ${slotEnd.toISOString()} oralig'ida bo'sh qabul vaqti taklif qilindi. ` +
              (link ? `Javob berish: ${link}` : "Qabulni tasdiqlash uchun klinika shifokori bilan bog'laning.");
            await this.channelQueue.add(
              "telegram-offer",
              {
                channel: "telegram",
                clinicId,
                recipientId: identity.externalUserId,
                text,
                businessConnectionId: connection.businessConnectionId,
                offerId: offer.id,
              },
              {
                jobId: `slot-offer-${offer.id}`,
                attempts: 5,
                backoff: { type: "exponential", delay: 2_000 },
                removeOnComplete: 200,
                removeOnFail: 500,
              },
            );
          }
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
          status: { in: ["pending", "approved"] },
          scheduledAt: { lte: now },
        },
        include: { patient: { select: { id: true, fullName: true } } },
        take: 100,
        orderBy: { scheduledAt: "asc" },
      });
      for (const task of dueTasks) {
        const preference = await tx.patientContactPreference.findUnique({
          where: { patientId: task.patientId },
        });
        if (
          task.attemptCount >= 20 ||
          preference?.consentRecall === false ||
          preference?.optedOutAt
        ) {
          await tx.recallTask.update({
            where: { id: task.id },
            data: {
              status: preference?.optedOutAt ? "opted_out" : "skipped",
              updatedAt: now,
            },
          });
          continue;
        }
        await tx.recallTask.update({
          where: { id: task.id },
          data: {
            status: "awaiting_approval",
            updatedAt: now,
          },
        });
      }
    });
  }
}
