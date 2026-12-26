import { createHash, randomBytes } from "node:crypto";
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { withClinic, type PrismaClient } from "@shifoai/db";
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
      return rows.map((row) => ({
        id: row.id,
        patientId: row.patientId,
        patientName: row.patient.fullName,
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
      }));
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
      if (preference?.optedOutAt || preference?.consentSmartFill === false) {
        throw new BadRequestException("Bemor Smart Calendar takliflariga rozilik bermagan.");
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
      return {
        id: row.id,
        patientId: row.patientId,
        patientName: patient.fullName,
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
    });
  }

  async updateWaitlistStatus(
    clinicId: string,
    id: string,
    status: "waiting" | "eligible" | "paused" | "cancelled",
  ): Promise<WaitlistEntry> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const existing = await tx.waitlistEntry.findFirst({
        where: { id, clinicId },
        include: { patient: { select: { fullName: true } } },
      });
      if (!existing) throw new NotFoundException("Kutish ro'yxati topilmadi.");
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
    return withClinic(this.prisma, clinicId, async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${clinicId}))`;
      const entry = await tx.waitlistEntry.findFirst({
        where: { id: input.waitlistEntryId, clinicId },
        include: { patient: { select: { fullName: true } } },
      });
      if (!entry) throw new NotFoundException("Kutish ro'yxati topilmadi.");
      const slotStart = new Date(input.slotStart);
      const slotEnd = new Date(input.slotEnd);
      if (slotStart >= slotEnd) throw new BadRequestException("Slot vaqti noto'g'ri.");
      if (slotEnd.getTime() - slotStart.getTime() < entry.durationMinutes * 60_000) {
        throw new BadRequestException("Slot bemor uchun yetarli emas.");
      }
      const conflict = await tx.appointment.findMany({
        where: {
          clinicId,
          status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
          startsAt: { lt: slotEnd },
          OR: [{ endsAt: { gt: slotStart } }, { endsAt: null, startsAt: { gte: slotStart, lt: slotEnd } }],
        },
        select: { id: true },
      });
      if (conflict.length > 0) throw new ConflictException("Bu vaqt band.");
      const activeHold = await tx.appointmentHold.findFirst({
        where: {
          clinicId,
          status: "active",
          expiresAt: { gt: new Date() },
          slotStart: { lt: slotEnd },
          slotEnd: { gt: slotStart },
        },
        select: { id: true },
      });
      if (activeHold) throw new ConflictException("Bu vaqt uchun faol hold mavjud.");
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
          channel: input.channel ?? entry.channel,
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
          eventType: "slot.offer.sent",
          details: {},
        },
      });
      return {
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
      };
    });
  }

  async declineOffer(clinicId: string, rawToken: string): Promise<{ ok: true }> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const offer = await tx.slotOffer.findFirst({
        where: { clinicId, tokenHash: hashToken(rawToken) },
      });
      if (!offer) throw new NotFoundException("Taklif topilmadi.");
      if (offer.status !== "offered") throw new ConflictException("Taklif allaqachon ishlatilgan.");
      await tx.slotOffer.update({
        where: { id: offer.id },
        data: { status: "declined", respondedAt: new Date() },
      });
      await tx.appointmentHold.updateMany({
        where: { clinicId, offerId: offer.id, status: "active" },
        data: { status: "released" },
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
        include: { waitlistEntry: true },
      });
      if (!offer) throw new NotFoundException("Taklif topilmadi.");
      if (offer.status !== "offered") throw new ConflictException("Taklif allaqachon ishlatilgan.");
      if (offer.expiresAt.getTime() <= Date.now()) {
        await tx.slotOffer.update({ where: { id: offer.id }, data: { status: "expired", respondedAt: new Date() } });
        throw new ConflictException("Taklif muddati tugagan.");
      }
      const conflict = await tx.appointment.findMany({
        where: {
          clinicId,
          status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
          startsAt: { lt: offer.slotEnd },
          OR: [{ endsAt: { gt: offer.slotStart } }, { endsAt: null, startsAt: { gte: offer.slotStart, lt: offer.slotEnd } }],
        },
        select: { id: true },
      });
      if (conflict.length > 0) throw new ConflictException("Slot allaqachon band.");
      const appointment = await tx.appointment.create({
        data: {
          clinicId,
          patientId: offer.patientId,
          serviceId: offer.waitlistEntry.serviceId,
          startsAt: offer.slotStart,
          endsAt: offer.slotEnd,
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
      await tx.slotOffer.updateMany({
        where: {
          clinicId,
          status: "offered",
          slotStart: { lt: offer.slotEnd },
          slotEnd: { gt: offer.slotStart },
        },
        data: { status: "superseded" },
      });
      await tx.appointmentHold.updateMany({
        where: {
          clinicId,
          status: "active",
          slotStart: { lt: offer.slotEnd },
          slotEnd: { gt: offer.slotStart },
        },
        data: { status: "released" },
      });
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
      const [holds, offers, acceptedBookings] = await Promise.all([
        tx.appointmentHold.findMany({ where: { clinicId }, select: { status: true } }),
        tx.slotOffer.findMany({
          where: { clinicId },
          select: { status: true, createdAt: true, respondedAt: true },
        }),
        tx.bookingLog.findMany({
          where: { clinicId, eventType: "booking.confirmed", appointmentId: { not: null } },
          select: { appointmentId: true },
        }),
      ]);
      const uniqueFilled = acceptedBookings.filter((row) => row.appointmentId).length;
      const accepted = offers.filter((offer) => offer.status === "accepted").length;
      const declined = offers.filter((offer) => offer.status === "declined").length;
      const terminal = accepted + declined;
      const acceptanceSamples = offers
        .filter((offer) => offer.status === "accepted" && offer.respondedAt)
        .map((offer) => (offer.respondedAt!.getTime() - offer.createdAt.getTime()) / 60_000);
      const appointmentIds = acceptedBookings.map((row) => row.appointmentId).filter((id): id is string => Boolean(id));
      const appointments = appointmentIds.length
        ? await tx.appointment.findMany({ where: { clinicId, id: { in: appointmentIds }, status: "completed" }, select: { paidAmountUzs: true } })
        : [];
      return {
        availableSlots: holds.length,
        filledSlots: uniqueFilled,
        unfilledSlots: Math.max(0, holds.length - uniqueFilled),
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
