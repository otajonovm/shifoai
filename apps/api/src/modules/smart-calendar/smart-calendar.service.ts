import { createHash, randomBytes } from "node:crypto";
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { createTelegramBusinessAdapterFromEnv } from "@shifoai/channels";
import { withClinic, type ClinicTransaction, type PrismaClient } from "@shifoai/db";
import type {
  SlotOffer,
  SlotOfferCreate,
  WaitlistCreate,
  WaitlistEntry,
} from "@shifoai/schemas";
import { PRISMA } from "../../common/prisma.module.js";

const ACTIVE_APPOINTMENT_STATUSES = ["scheduled", "confirmed", "completed"] as const;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function dateIso(value: Date): string {
  return value.toISOString();
}

function channelsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function hasSmartFillConsent(
  preference: { consentSmartFill: boolean; optedOutAt: Date | null; allowedChannels: unknown } | null,
  channel: string,
): boolean {
  return Boolean(
    preference &&
      preference.consentSmartFill === true &&
      !preference.optedOutAt &&
      channelsOf(preference.allowedChannels).includes(channel),
  );
}

function intervalsOverlap(startA: number, endA: number, startB: number, endB: number): boolean {
  return startA < endB && startB < endA;
}

async function assertSlotFree(
  tx: ClinicTransaction,
  clinicId: string,
  slotStart: Date,
  slotEnd: Date,
  bufferMinutes: number,
  ignoreOfferId?: string,
): Promise<void> {
  const blockEnd = slotEnd.getTime() + bufferMinutes * 60_000;
  const appointments = await tx.appointment.findMany({
    where: { clinicId, status: { in: [...ACTIVE_APPOINTMENT_STATUSES] } },
    select: { startsAt: true, endsAt: true, bufferMinutes: true },
  });
  const appointmentConflict = appointments.some((row) => {
    const otherEnd = (row.endsAt?.getTime() ?? row.startsAt.getTime()) + (row.bufferMinutes ?? bufferMinutes) * 60_000;
    return intervalsOverlap(slotStart.getTime(), blockEnd, row.startsAt.getTime(), otherEnd);
  });
  if (appointmentConflict) throw new ConflictException("Bu vaqt band.");

  const holds = await tx.appointmentHold.findMany({
    where: {
      clinicId,
      status: "active",
      expiresAt: { gt: new Date() },
      ...(ignoreOfferId ? { offerId: { not: ignoreOfferId } } : {}),
    },
    select: { slotStart: true, slotEnd: true },
  });
  const holdConflict = holds.some((hold) =>
    intervalsOverlap(
      slotStart.getTime(),
      blockEnd,
      hold.slotStart.getTime(),
      hold.slotEnd.getTime() + bufferMinutes * 60_000,
    ),
  );
  if (holdConflict) throw new ConflictException("Bu vaqt uchun faol hold mavjud.");
}

@Injectable()
export class SmartCalendarService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async listWaitlist(clinicId: string): Promise<WaitlistEntry[]> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const rows = await tx.waitlistEntry.findMany({
        where: { clinicId },
        include: { patient: { select: { fullName: true } } },
        orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
      });
      return rows.map((row) => this.mapWaitlist(row, row.patient.fullName));
    });
  }

  async createWaitlistEntry(clinicId: string, input: WaitlistCreate): Promise<WaitlistEntry> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const patient = await tx.patient.findFirst({
        where: { id: input.patientId, clinicId, mergedIntoId: null },
        select: { id: true, fullName: true },
      });
      if (!patient) throw new NotFoundException("Bemor topilmadi.");
      const preference = await tx.patientContactPreference.findUnique({ where: { patientId: patient.id } });
      if (!hasSmartFillConsent(preference, input.channel)) {
        throw new BadRequestException("Bemor Smart Calendar takliflariga rozilik bermagan.");
      }
      if (input.serviceId) {
        const service = await tx.service.findFirst({
          where: { id: input.serviceId, clinicId, isActive: true },
          select: { id: true },
        });
        if (!service) throw new BadRequestException("Xizmat shu klinikaga tegishli emas.");
      }
      const availableFrom = new Date(input.availableFrom);
      const availableUntil = new Date(input.availableUntil);
      if (availableFrom >= availableUntil) throw new BadRequestException("Qulay sana oralig'i noto'g'ri.");
      const row = await tx.waitlistEntry.create({
        data: {
          clinicId,
          patientId: patient.id,
          serviceId: input.serviceId ?? null,
          preferredDoctorId: input.preferredDoctorId ?? null,
          allowedDoctorIds: input.allowedDoctorIds,
          durationMinutes: input.durationMinutes,
          preferredDays: input.preferredDays,
          preferredTimeFrom: input.preferredTimeFrom,
          preferredTimeTo: input.preferredTimeTo,
          availableFrom,
          availableUntil,
          priority: input.priority,
          reason: input.reason ?? null,
          channel: input.channel,
        },
      });
      await tx.bookingLog.create({
        data: {
          clinicId,
          patientId: patient.id,
          eventType: "waitlist.entry.created",
          details: { waitlistEntryId: row.id },
        },
      });
      return this.mapWaitlist(row, patient.fullName);
    });
  }

  async updateWaitlistStatus(
    clinicId: string,
    id: string,
    status: "waiting" | "eligible" | "paused" | "cancelled",
  ): Promise<WaitlistEntry> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${clinicId}))`;
      const existing = await tx.waitlistEntry.findFirst({
        where: { id, clinicId },
        include: { patient: { select: { fullName: true } } },
      });
      if (!existing) throw new NotFoundException("Kutish ro'yxati topilmadi.");
      if (status === "paused" || status === "cancelled") {
        const openOffers = await tx.slotOffer.findMany({
          where: { clinicId, waitlistEntryId: existing.id, status: "offered" },
          select: { id: true },
        });
        if (openOffers.length > 0) {
          const offerIds = openOffers.map((offer) => offer.id);
          await tx.slotOffer.updateMany({
            where: { id: { in: offerIds } },
            data: { status: "cancelled", respondedAt: new Date() },
          });
          await tx.appointmentHold.updateMany({
            where: { clinicId, offerId: { in: offerIds }, status: "active" },
            data: { status: "released" },
          });
        }
      }
      const row = await tx.waitlistEntry.update({
        where: { id: existing.id },
        data: { status },
      });
      return this.mapWaitlist(row, existing.patient.fullName);
    });
  }

  async listOffers(clinicId: string): Promise<SlotOffer[]> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const rows = await tx.slotOffer.findMany({
        where: { clinicId },
        include: { patient: { select: { fullName: true } } },
        orderBy: { createdAt: "desc" },
      });
      return rows.map((row) => ({
        id: row.id,
        patientId: row.patientId,
        patientName: row.patient.fullName,
        waitlistEntryId: row.waitlistEntryId,
        slotStart: dateIso(row.slotStart),
        slotEnd: dateIso(row.slotEnd),
        channel: row.channel,
        status: row.status,
        expiresAt: dateIso(row.expiresAt),
        respondedAt: row.respondedAt ? dateIso(row.respondedAt) : null,
        createdAt: dateIso(row.createdAt),
      }));
    });
  }

  async createOffer(clinicId: string, input: SlotOfferCreate): Promise<SlotOffer> {
    const created = await withClinic(this.prisma, clinicId, async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${clinicId}))`;
      const entry = await tx.waitlistEntry.findFirst({
        where: { id: input.waitlistEntryId, clinicId },
        include: { patient: { select: { fullName: true, mergedIntoId: true } } },
      });
      if (!entry) throw new NotFoundException("Kutish ro'yxati topilmadi.");
      if (entry.patient.mergedIntoId) throw new BadRequestException("Birlashtirilgan bemorga taklif yuborilmaydi.");
      if (entry.status !== "waiting" && entry.status !== "eligible") {
        throw new ConflictException("Bu kutish yozuviga hozir taklif yuborib bo'lmaydi.");
      }
      const channel = input.channel ?? entry.channel;
      const preference = await tx.patientContactPreference.findUnique({ where: { patientId: entry.patientId } });
      if (!hasSmartFillConsent(preference, channel)) {
        throw new BadRequestException("Bemor Smart Calendar takliflariga rozilik bermagan.");
      }
      const clinic = await tx.clinic.findFirst({ where: { id: clinicId }, select: { slotBufferMinutes: true } });
      if (!clinic) throw new NotFoundException();
      const slotStart = new Date(input.slotStart);
      const slotEnd = new Date(input.slotEnd);
      if (slotStart >= slotEnd) throw new BadRequestException("Slot vaqti noto'g'ri.");
      if (slotEnd.getTime() - slotStart.getTime() < entry.durationMinutes * 60_000) {
        throw new BadRequestException("Slot bemor uchun yetarli emas.");
      }
      await assertSlotFree(tx, clinicId, slotStart, slotEnd, clinic.slotBufferMinutes);
      const rawToken = randomBytes(32).toString("base64url");
      const expiresAt = new Date(Date.now() + input.expiresInMinutes * 60_000);
      const offer = await tx.slotOffer.create({
        data: {
          clinicId,
          patientId: entry.patientId,
          waitlistEntryId: entry.id,
          slotStart,
          slotEnd,
          tokenHash: hashToken(rawToken),
          channel,
          status: "offered",
          expiresAt,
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
      await tx.waitlistEntry.update({ where: { id: entry.id }, data: { status: "offered" } });
      await tx.bookingLog.create({
        data: {
          clinicId,
          patientId: entry.patientId,
          offerId: offer.id,
          eventType: "slot.offer.created",
          details: {},
        },
      });
      return {
        offer: {
          id: offer.id,
          patientId: offer.patientId,
          patientName: entry.patient.fullName,
          waitlistEntryId: offer.waitlistEntryId,
          slotStart: dateIso(offer.slotStart),
          slotEnd: dateIso(offer.slotEnd),
          channel: offer.channel,
          status: offer.status,
          expiresAt: dateIso(offer.expiresAt),
          respondedAt: null,
          createdAt: dateIso(offer.createdAt),
        } satisfies SlotOffer,
        rawToken,
        patientId: entry.patientId,
        firstName: entry.patient.fullName.trim().split(/\s+/)[0] ?? "Aziz",
        channel,
        slotStart,
        slotEnd,
      };
    });

    const delivered = await this.deliverOffer({
      clinicId,
      offerId: created.offer.id,
      patientId: created.patientId,
      firstName: created.firstName,
      channel: created.channel,
      rawToken: created.rawToken,
      slotStart: created.slotStart,
      slotEnd: created.slotEnd,
    });
    if (!delivered) {
      await withClinic(this.prisma, clinicId, async (tx) => {
        await tx.slotOffer.updateMany({
          where: { id: created.offer.id, clinicId, status: "offered" },
          data: { status: "cancelled", respondedAt: new Date() },
        });
        await tx.appointmentHold.updateMany({
          where: { clinicId, offerId: created.offer.id, status: "active" },
          data: { status: "released" },
        });
        await tx.waitlistEntry.updateMany({
          where: { id: created.offer.waitlistEntryId, clinicId, status: "offered" },
          data: { status: "waiting" },
        });
      });
      throw new BadRequestException("Taklif yuborilmadi. Telegram kanalini tekshiring.");
    }
    return created.offer;
  }

  async declineOffer(clinicId: string, rawToken: string): Promise<{ ok: true }> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${clinicId}))`;
      const offer = await tx.slotOffer.findFirst({
        where: { clinicId, tokenHash: hashToken(rawToken) },
      });
      if (!offer) throw new NotFoundException("Taklif topilmadi.");
      if (offer.status !== "offered") throw new ConflictException("Taklif allaqachon ishlatilgan.");
      if (offer.expiresAt.getTime() <= Date.now()) {
        await tx.slotOffer.update({ where: { id: offer.id }, data: { status: "expired", respondedAt: new Date() } });
        await tx.appointmentHold.updateMany({
          where: { clinicId, offerId: offer.id, status: "active" },
          data: { status: "expired" },
        });
        await tx.waitlistEntry.updateMany({
          where: { id: offer.waitlistEntryId, clinicId, status: "offered" },
          data: { status: "waiting" },
        });
        throw new ConflictException("Taklif muddati tugagan.");
      }
      await tx.slotOffer.update({
        where: { id: offer.id },
        data: { status: "declined", respondedAt: new Date() },
      });
      await tx.appointmentHold.updateMany({
        where: { clinicId, offerId: offer.id, status: "active" },
        data: { status: "released" },
      });
      await tx.waitlistEntry.updateMany({
        where: { id: offer.waitlistEntryId, clinicId, status: "offered" },
        data: { status: "waiting" },
      });
      await tx.bookingLog.create({
        data: {
          clinicId,
          patientId: offer.patientId,
          offerId: offer.id,
          eventType: "slot.offer.declined",
          details: {},
        },
      });
      return { ok: true };
    });
  }

  async acceptOffer(clinicId: string, actorId: string, rawToken: string): Promise<{ appointmentId: string }> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${clinicId}))`;
      const tokenHash = hashToken(rawToken);
      const offer = await tx.slotOffer.findFirst({
        where: { clinicId, tokenHash },
        include: {
          waitlistEntry: true,
          patient: { select: { mergedIntoId: true } },
        },
      });
      if (!offer) throw new NotFoundException("Taklif topilmadi.");
      if (offer.status !== "offered") throw new ConflictException("Taklif allaqachon ishlatilgan.");
      if (offer.expiresAt.getTime() <= Date.now()) {
        await tx.slotOffer.update({ where: { id: offer.id }, data: { status: "expired", respondedAt: new Date() } });
        await tx.appointmentHold.updateMany({
          where: { clinicId, offerId: offer.id, status: "active" },
          data: { status: "expired" },
        });
        throw new ConflictException("Taklif muddati tugagan.");
      }
      if (offer.waitlistEntry.status !== "offered") {
        throw new ConflictException("Kutish yozuvi endi taklif holatida emas.");
      }
      if (offer.patient.mergedIntoId) throw new ConflictException("Bemor yozuvi birlashtirilgan.");
      const preference = await tx.patientContactPreference.findUnique({ where: { patientId: offer.patientId } });
      if (!hasSmartFillConsent(preference, offer.channel)) {
        throw new ConflictException("Bemor taklifga rozilik bermagan.");
      }
      const clinic = await tx.clinic.findFirst({ where: { id: clinicId }, select: { slotBufferMinutes: true } });
      if (!clinic) throw new NotFoundException();
      if (offer.waitlistEntry.serviceId) {
        const service = await tx.service.findFirst({
          where: { id: offer.waitlistEntry.serviceId, clinicId, isActive: true },
          select: { id: true },
        });
        if (!service) throw new ConflictException("Xizmat endi mavjud emas.");
      }
      await assertSlotFree(
        tx,
        clinicId,
        offer.slotStart,
        offer.slotEnd,
        clinic.slotBufferMinutes,
        offer.id,
      );
      const appointment = await tx.appointment.create({
        data: {
          clinicId,
          patientId: offer.patientId,
          serviceId: offer.waitlistEntry.serviceId,
          startsAt: offer.slotStart,
          endsAt: offer.slotEnd,
          bufferMinutes: clinic.slotBufferMinutes,
          status: "confirmed",
          source: "smart_calendar",
          createdBy: actorId,
        },
      });
      await tx.slotOffer.update({
        where: { id: offer.id },
        data: { status: "accepted", respondedAt: new Date() },
      });
      await tx.appointmentHold.updateMany({
        where: { clinicId, offerId: offer.id, status: "active" },
        data: { status: "consumed" },
      });
      await tx.waitlistEntry.update({
        where: { id: offer.waitlistEntryId },
        data: { status: "booked" },
      });
      const overlapping = await tx.slotOffer.findMany({
        where: {
          clinicId,
          status: "offered",
          id: { not: offer.id },
          slotStart: { lt: offer.slotEnd },
          slotEnd: { gt: offer.slotStart },
        },
        select: { id: true, waitlistEntryId: true },
      });
      if (overlapping.length > 0) {
        await tx.slotOffer.updateMany({
          where: { id: { in: overlapping.map((row) => row.id) } },
          data: { status: "superseded", respondedAt: new Date() },
        });
        await tx.appointmentHold.updateMany({
          where: { clinicId, offerId: { in: overlapping.map((row) => row.id) }, status: "active" },
          data: { status: "released" },
        });
        await tx.waitlistEntry.updateMany({
          where: { id: { in: overlapping.map((row) => row.waitlistEntryId) }, status: "offered" },
          data: { status: "waiting" },
        });
      }
      await tx.bookingLog.create({
        data: {
          clinicId,
          patientId: offer.patientId,
          appointmentId: appointment.id,
          offerId: offer.id,
          eventType: "booking.confirmed",
          details: {},
        },
      });
      return { appointmentId: appointment.id };
    });
  }

  async stats(clinicId: string): Promise<{
    availableSlots: number; filledSlots: number; unfilledSlots: number;
    offersSent: number; acceptedPercent: number; declinedPercent: number;
    averageAcceptanceMinutes: number; realizedRevenueUzs: number;
  }> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const now = new Date();
      const [activeHolds, offers, acceptedBookings] = await Promise.all([
        tx.appointmentHold.count({
          where: { clinicId, status: "active", expiresAt: { gt: now } },
        }),
        tx.slotOffer.findMany({
          where: { clinicId },
          select: { status: true, createdAt: true, respondedAt: true },
        }),
        tx.bookingLog.findMany({
          where: { clinicId, eventType: "booking.confirmed", appointmentId: { not: null } },
          select: { appointmentId: true },
        }),
      ]);
      const uniqueFilled = new Set(
        acceptedBookings.map((row) => row.appointmentId).filter((id): id is string => Boolean(id)),
      ).size;
      const accepted = offers.filter((offer) => offer.status === "accepted").length;
      const declined = offers.filter((offer) => offer.status === "declined").length;
      const terminal = accepted + declined;
      const acceptanceSamples = offers
        .filter((offer) => offer.status === "accepted" && offer.respondedAt)
        .map((offer) => (offer.respondedAt!.getTime() - offer.createdAt.getTime()) / 60_000);
      const appointmentIds = [...new Set(
        acceptedBookings.map((row) => row.appointmentId).filter((id): id is string => Boolean(id)),
      )];
      const appointments = appointmentIds.length
        ? await tx.appointment.findMany({
            where: { clinicId, id: { in: appointmentIds }, status: "completed" },
            select: { paidAmountUzs: true },
          })
        : [];
      return {
        availableSlots: activeHolds,
        filledSlots: uniqueFilled,
        unfilledSlots: Math.max(0, activeHolds),
        offersSent: offers.length,
        acceptedPercent: terminal ? (accepted / terminal) * 100 : 0,
        declinedPercent: terminal ? (declined / terminal) * 100 : 0,
        averageAcceptanceMinutes: acceptanceSamples.length
          ? acceptanceSamples.reduce((sum, value) => sum + value, 0) / acceptanceSamples.length
          : 0,
        realizedRevenueUzs: appointments.reduce((sum, row) => sum + row.paidAmountUzs, 0),
      };
    });
  }

  private async deliverOffer(input: {
    clinicId: string;
    offerId: string;
    patientId: string;
    firstName: string;
    channel: string;
    rawToken: string;
    slotStart: Date;
    slotEnd: Date;
  }): Promise<boolean> {
    if (input.channel !== "telegram") return false;
    const target = await withClinic(this.prisma, input.clinicId, async (tx) => {
      const preference = await tx.patientContactPreference.findUnique({ where: { patientId: input.patientId } });
      if (!hasSmartFillConsent(preference, "telegram")) return null;
      const identity = await tx.channelIdentity.findFirst({
        where: {
          clinicId: input.clinicId,
          patientId: input.patientId,
          channelAccount: { kind: "telegram" },
        },
        orderBy: { updatedAt: "desc" },
      });
      const connection = await tx.channelConnection.findFirst({
        where: { clinicId: input.clinicId, channel: "telegram_business", status: "active" },
        orderBy: { updatedAt: "desc" },
      });
      if (!identity || !connection?.businessConnectionId) return null;
      return {
        chatId: identity.externalUserId,
        businessConnectionId: connection.businessConnectionId,
      };
    });
    if (!target) return false;
    const origin = process.env["WEB_ORIGIN"]?.trim().replace(/\/$/, "") ?? "";
    if (!origin) return false;
    const link = `${origin}/offer?clinic=${encodeURIComponent(input.clinicId)}#${encodeURIComponent(input.rawToken)}`;
    const text =
      `Assalomu alaykum, ${input.firstName}. ` +
      `Sizga ${input.slotStart.toISOString()} va ${input.slotEnd.toISOString()} oralig'ida bo'sh qabul vaqti taklif qilindi. ` +
      `Javob berish: ${link}`;
    try {
      const adapter = createTelegramBusinessAdapterFromEnv();
      const delivered = await adapter.sendText({
        chatId: target.chatId,
        text,
        businessConnectionId: target.businessConnectionId,
      });
      await withClinic(this.prisma, input.clinicId, async (tx) => {
        await tx.bookingLog.create({
          data: {
            clinicId: input.clinicId,
            patientId: input.patientId,
            offerId: input.offerId,
            eventType: "slot.offer.delivery.sent",
            details: { externalMessageId: delivered.externalMessageId },
          },
        });
      });
      return true;
    } catch {
      return false;
    }
  }

  private mapWaitlist(row: {
    id: string; patientId: string; serviceId: string | null; preferredDoctorId: string | null; allowedDoctorIds: unknown; durationMinutes: number;
    preferredDays: unknown; preferredTimeFrom: string; preferredTimeTo: string;
    availableFrom: Date; availableUntil: Date; priority: number; status: WaitlistEntry["status"];
    channel: string; createdAt: Date;
  }, patientName: string): WaitlistEntry {
    return {
      id: row.id,
      patientId: row.patientId,
      patientName,
      serviceId: row.serviceId,
      preferredDoctorId: row.preferredDoctorId,
      allowedDoctorIds: row.allowedDoctorIds as string[],
      durationMinutes: row.durationMinutes,
      preferredDays: row.preferredDays as number[],
      preferredTimeFrom: row.preferredTimeFrom,
      preferredTimeTo: row.preferredTimeTo,
      availableFrom: dateIso(row.availableFrom),
      availableUntil: dateIso(row.availableUntil),
      priority: row.priority,
      status: row.status,
      channel: row.channel,
      createdAt: dateIso(row.createdAt),
    };
  }
}
