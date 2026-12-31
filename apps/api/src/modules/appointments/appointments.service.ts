import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { withClinic, type ClinicTransaction, type PrismaClient } from "@shifoai/db";
import {
  dbStatusToUi,
  uiStatusToDb,
  type Appointment,
  type AppointmentCheckout,
  type AppointmentCreate,
  type AppointmentListQuery,
  type AppointmentSettleDebt,
  type AppointmentStatusUpdate,
  type AppointmentUpdate,
  type AppointmentUiStatus,
  type AvailableSlotsQuery,
  type AvailableSlotsResponse,
  type TodayDashboardResponse,
} from "@shifoai/schemas";
import { PRISMA } from "../../common/prisma.module.js";
import {
  isPastStart,
  parseAppointmentStart,
  SLOT_IN_PAST,
  SLOT_IN_PAST_MESSAGE,
  SLOT_UNAVAILABLE,
  SLOT_UNAVAILABLE_MESSAGE,
  slotMatchesAvailable,
} from "./booking-rules.js";
import {
  addMinutesIso,
  generateSlots,
  tashkentDateTime,
  tashkentYmd,
  type BusyInterval,
  type WorkingHoursInput,
} from "./slots.js";

export type AppointmentActorType = "doctor" | "ai";

export type AppointmentCreateOptions = {
  actorType?: AppointmentActorType;
  enforceAvailableSlot?: boolean;
  now?: Date;
};

type AppointmentRow = {
  id: string;
  clinicId: string;
  patientId: string;
  serviceId: string | null;
  startsAt: Date;
  endsAt: Date | null;
  bufferMinutes: number;
  status: "scheduled" | "confirmed" | "completed" | "cancelled" | "no_show";
  source: string;
  notes: string | null;
  cancelledReason: string | null;
  createdBy: string | null;
  paidAmountUzs: number;
  debtAmountUzs: number;
  clinicalNote: string | null;
  createdAt: Date;
  updatedAt: Date;
  patient?: { fullName: string };
  service?: { name: string; durationMinutes: number } | null;
};

const ACTIVE_STATUSES = ["scheduled", "confirmed", "completed"] as const;

function mapAppointment(row: AppointmentRow, now = new Date()): Appointment {
  return {
    id: row.id,
    clinicId: row.clinicId,
    patientId: row.patientId,
    patientName: row.patient?.fullName,
    serviceId: row.serviceId,
    serviceName: row.service?.name ?? null,
    serviceDurationMinutes: row.service?.durationMinutes ?? null,
    startAt: row.startsAt.toISOString(),
    endAt: row.endsAt ? row.endsAt.toISOString() : null,
    bufferMinutes: row.bufferMinutes,
    status: dbStatusToUi(row.status, row.startsAt, now),
    source: (row.source as Appointment["source"]) || "manual",
    notes: row.notes,
    cancelledReason: row.cancelledReason,
    createdBy: row.createdBy,
    paidAmountUzs: row.paidAmountUzs ?? 0,
    debtAmountUzs: row.debtAmountUzs ?? 0,
    clinicalNote: row.clinicalNote ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function assertNoOverlap(
  tx: ClinicTransaction,
  clinicId: string,
  startsAt: Date,
  endsAt: Date,
  bufferMinutes: number,
  excludeId?: string,
): Promise<void> {
  // Serialize creates/updates per clinic for the solo-chair calendar.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${clinicId}))`;
  const blockEndMs = endsAt.getTime() + bufferMinutes * 60_000;
  const startMs = startsAt.getTime();
  const existing = await tx.appointment.findMany({
    where: {
      clinicId,
      status: { in: [...ACTIVE_STATUSES] },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true, startsAt: true, endsAt: true, bufferMinutes: true },
  });
  const conflict = existing.some((row) => {
    const otherStart = row.startsAt.getTime();
    const otherEnd =
      (row.endsAt?.getTime() ?? otherStart) + (row.bufferMinutes ?? 0) * 60_000;
    return startMs < otherEnd && otherStart < blockEndMs;
  });
  if (conflict) {
    throw new ConflictException({
      code: "SLOT_CONFLICT",
      message: "Bu vaqt band. Boshqa slot tanlang.",
    });
  }
  const holds = await tx.appointmentHold.findMany({
    where: {
      clinicId,
      status: "active",
      expiresAt: { gt: new Date() },
    },
    select: { slotStart: true, slotEnd: true },
  });
  const holdConflict = holds.some((hold) => {
    const otherEnd = hold.slotEnd.getTime() + bufferMinutes * 60_000;
    return startMs < otherEnd && hold.slotStart.getTime() < blockEndMs;
  });
  if (holdConflict) {
    throw new ConflictException({
      code: "SLOT_CONFLICT",
      message: "Bu vaqt band. Boshqa slot tanlang.",
    });
  }
}

@Injectable()
export class AppointmentsService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  list(clinicId: string, query: AppointmentListQuery): Promise<Appointment[]> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const where: Record<string, unknown> = { clinicId };
      if (query.patientId) where.patientId = query.patientId;
      if (query.from || query.to) {
        where.startsAt = {
          ...(query.from ? { gte: new Date(query.from) } : {}),
          ...(query.to ? { lt: new Date(query.to) } : {}),
        };
      }
      if (query.status) {
        const db = uiStatusToDb(query.status);
        where.status = db;
      }
      const rows = await tx.appointment.findMany({
        where,
        include: {
          patient: { select: { fullName: true } },
          service: { select: { name: true, durationMinutes: true } },
        },
        orderBy: { startsAt: "asc" },
      });
      return rows.map((row) => mapAppointment(row as AppointmentRow));
    });
  }

  getById(clinicId: string, id: string): Promise<Appointment> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const row = await tx.appointment.findFirst({
        where: { id, clinicId },
        include: {
          patient: { select: { fullName: true } },
          service: { select: { name: true, durationMinutes: true } },
        },
      });
      if (!row) throw new NotFoundException();
      return mapAppointment(row as AppointmentRow);
    });
  }

  async slots(
    clinicId: string,
    query: AvailableSlotsQuery,
  ): Promise<AvailableSlotsResponse> {
    return withClinic(this.prisma, clinicId, (tx) => this.computeSlots(tx, clinicId, query));
  }

  private mapWorkingHours(
    hours: Array<{
      weekday: number;
      isOpen: boolean;
      startTime: string | null;
      endTime: string | null;
      breaks: unknown;
    }>,
  ): WorkingHoursInput[] {
    return hours.map((h) => ({
      weekday: h.weekday,
      isOpen: h.isOpen,
      startTime: h.startTime,
      endTime: h.endTime,
      breaks: (Array.isArray(h.breaks) ? h.breaks : []) as Array<{
        start: string;
        end: string;
      }>,
    }));
  }

  private async computeSlots(
    tx: ClinicTransaction,
    clinicId: string,
    query: AvailableSlotsQuery,
    now = new Date(),
  ): Promise<AvailableSlotsResponse> {
    const [service, clinic, hours, appointments] = await Promise.all([
      tx.service.findFirst({ where: { id: query.serviceId, clinicId, isActive: true } }),
      tx.clinic.findFirst({ where: { id: clinicId } }),
      tx.workingHours.findMany({ where: { clinicId } }),
      tx.appointment.findMany({
        where: {
          clinicId,
          status: { in: [...ACTIVE_STATUSES] },
          startsAt: {
            gte: tashkentDateTime(query.date, "00:00"),
            lt: tashkentDateTime(query.date, "23:59"),
          },
        },
      }),
    ]);
    if (!service || !clinic) throw new NotFoundException();

    const bufferMinutes = clinic.slotBufferMinutes;
    const busy: BusyInterval[] = appointments.map((row) => {
      const startMs = row.startsAt.getTime();
      const endBase = row.endsAt?.getTime() ?? startMs + service.durationMinutes * 60_000;
      const endMs = endBase + (row.bufferMinutes || bufferMinutes) * 60_000;
      return { startMs, endMs };
    });

    const slots = generateSlots({
      dateYmd: query.date,
      durationMinutes: service.durationMinutes,
      bufferMinutes,
      workingHours: this.mapWorkingHours(hours),
      busy,
      now,
    });

    return {
      date: query.date,
      serviceId: service.id,
      durationMinutes: service.durationMinutes,
      bufferMinutes,
      slots,
    };
  }

  create(
    clinicId: string,
    actorId: string,
    input: AppointmentCreate,
    options: AppointmentCreateOptions = {},
  ): Promise<Appointment> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const [patient, service, clinic] = await Promise.all([
        tx.patient.findFirst({
          where: { id: input.patientId, clinicId, mergedIntoId: null },
        }),
        tx.service.findFirst({ where: { id: input.serviceId, clinicId, isActive: true } }),
        tx.clinic.findFirst({ where: { id: clinicId } }),
      ]);
      if (!patient || !service || !clinic) throw new NotFoundException();

      let startsAt: Date;
      try {
        startsAt = parseAppointmentStart(input.startAt);
      } catch {
        throw new BadRequestException({
          code: "INVALID_START",
          message: "Qabul vaqti noto'g'ri.",
        });
      }
      const now = options.now ?? new Date();
      const actorType = options.actorType ?? "doctor";
      const enforceAvailableSlot = options.enforceAvailableSlot ?? actorType === "ai";
      const allowPast = actorType === "doctor" && input.allowPast === true;

      if (isPastStart(startsAt, now) && !allowPast) {
        throw new BadRequestException({
          code: SLOT_IN_PAST,
          message: SLOT_IN_PAST_MESSAGE,
        });
      }

      if (enforceAvailableSlot) {
        const available = await this.computeSlots(
          tx,
          clinicId,
          { date: tashkentYmd(startsAt), serviceId: service.id },
          now,
        );
        if (!slotMatchesAvailable(startsAt, available.slots)) {
          throw new BadRequestException({
            code: SLOT_UNAVAILABLE,
            message: SLOT_UNAVAILABLE_MESSAGE,
            slots: available.slots.slice(0, 8),
          });
        }
      }

      const endsAt = new Date(startsAt.getTime() + service.durationMinutes * 60_000);
      const bufferMinutes = clinic.slotBufferMinutes;
      await assertNoOverlap(tx, clinicId, startsAt, endsAt, bufferMinutes);

      const row = await tx.appointment.create({
        data: {
          clinicId,
          patientId: patient.id,
          serviceId: service.id,
          startsAt,
          endsAt,
          bufferMinutes,
          status: "scheduled",
          source: input.source ?? "manual",
          notes: input.notes ?? null,
          createdBy: actorId,
        },
        include: {
          patient: { select: { fullName: true } },
          service: { select: { name: true, durationMinutes: true } },
        },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType,
          actorId,
          action: "appointment.create",
          entityType: "appointment",
          entityId: row.id,
        },
      });
      return mapAppointment(row as AppointmentRow);
    });
  }

  update(
    clinicId: string,
    actorId: string,
    id: string,
    input: AppointmentUpdate,
  ): Promise<Appointment> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const existing = await tx.appointment.findFirst({ where: { id, clinicId } });
      if (!existing) throw new NotFoundException();

      const serviceId = input.serviceId ?? existing.serviceId;
      const startsAt = input.startAt ? new Date(input.startAt) : existing.startsAt;
      let endsAt = existing.endsAt;

      const clinic = await tx.clinic.findFirst({ where: { id: clinicId } });
      if (!clinic) throw new NotFoundException();
      const bufferMinutes = clinic.slotBufferMinutes;

      if (serviceId) {
        const service = await tx.service.findFirst({
          where: { id: serviceId, clinicId, isActive: true },
        });
        if (!service) throw new NotFoundException();
        endsAt = new Date(startsAt.getTime() + service.durationMinutes * 60_000);
      } else if (input.startAt && existing.endsAt && existing.startsAt) {
        const duration = existing.endsAt.getTime() - existing.startsAt.getTime();
        endsAt = new Date(startsAt.getTime() + duration);
      }

      if (input.patientId) {
        const patient = await tx.patient.findFirst({
          where: { id: input.patientId, clinicId, mergedIntoId: null },
        });
        if (!patient) throw new NotFoundException();
      }

      if (!endsAt) {
        endsAt = new Date(startsAt.getTime() + 30 * 60_000);
      }
      await assertNoOverlap(tx, clinicId, startsAt, endsAt, bufferMinutes, id);

      const row = await tx.appointment.update({
        where: { id },
        data: {
          patientId: input.patientId,
          serviceId,
          startsAt,
          endsAt,
          bufferMinutes,
          notes: input.notes === undefined ? undefined : input.notes,
        },
        include: {
          patient: { select: { fullName: true } },
          service: { select: { name: true, durationMinutes: true } },
        },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId,
          action: "appointment.update",
          entityType: "appointment",
          entityId: id,
        },
      });
      if (input.startAt && existing.startsAt.getTime() !== startsAt.getTime()) {
        await tx.outboxEvent.create({
          data: {
            clinicId,
            type: "slot.available",
            payload: {
              appointmentId: existing.id,
              patientId: existing.patientId,
              slotStart: existing.startsAt.toISOString(),
              slotEnd: (existing.endsAt ?? existing.startsAt).toISOString(),
              serviceId: existing.serviceId,
              reason: "appointment.rescheduled",
              newSlotStart: startsAt.toISOString(),
            },
          },
        });
      }
      return mapAppointment(row as AppointmentRow);
    });
  }

  updateStatus(
    clinicId: string,
    actorId: string,
    id: string,
    input: AppointmentStatusUpdate,
    options: { actorType?: AppointmentActorType; patientId?: string } = {},
  ): Promise<Appointment> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const existing = await tx.appointment.findFirst({ where: { id, clinicId } });
      if (!existing) throw new NotFoundException();
      if (options.patientId && existing.patientId !== options.patientId) {
        throw new NotFoundException();
      }
      const dbStatus = uiStatusToDb(input.status);
      const row = await tx.appointment.update({
        where: { id },
        data: {
          status: dbStatus,
          cancelledReason:
            dbStatus === "cancelled"
              ? (input.cancelledReason ?? existing.cancelledReason)
              : null,
        },
        include: {
          patient: { select: { fullName: true } },
          service: { select: { name: true, durationMinutes: true } },
        },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: options.actorType ?? "doctor",
          actorId,
          action: "appointment.status",
          entityType: "appointment",
          entityId: id,
          metadata: { status: dbStatus },
        },
      });
      if (dbStatus === "cancelled") {
        await tx.outboxEvent.create({
          data: {
            clinicId,
            type: "slot.available",
            payload: {
              appointmentId: existing.id,
              patientId: existing.patientId,
              slotStart: existing.startsAt.toISOString(),
              slotEnd: (existing.endsAt ?? existing.startsAt).toISOString(),
              serviceId: existing.serviceId,
              reason: "appointment.cancelled",
            },
          },
        });
      }
      return mapAppointment(row as AppointmentRow);
    });
  }

  checkout(
    clinicId: string,
    actorId: string,
    id: string,
    input: AppointmentCheckout,
  ): Promise<Appointment> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const existing = await tx.appointment.findFirst({ where: { id, clinicId } });
      if (!existing) throw new NotFoundException();
      if (existing.status === "cancelled") {
        throw new BadRequestException("Bekor qilingan qabulni yopib bo'lmaydi.");
      }
      const row = await tx.appointment.update({
        where: { id },
        data: {
          paidAmountUzs: input.paidAmountUzs,
          debtAmountUzs: input.debtAmountUzs,
          clinicalNote:
            input.clinicalNote === undefined ? existing.clinicalNote : input.clinicalNote,
          status: input.complete === false ? existing.status : "completed",
        },
        include: {
          patient: { select: { fullName: true } },
          service: { select: { name: true, durationMinutes: true } },
        },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId,
          action: "appointment.checkout",
          entityType: "appointment",
          entityId: id,
          metadata: {
            paidAmountUzs: input.paidAmountUzs,
            debtAmountUzs: input.debtAmountUzs,
            complete: input.complete !== false,
          },
        },
      });
      return mapAppointment(row as AppointmentRow);
    });
  }

  settleDebt(
    clinicId: string,
    actorId: string,
    id: string,
    input: AppointmentSettleDebt,
  ): Promise<Appointment> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const existing = await tx.appointment.findFirst({ where: { id, clinicId } });
      if (!existing) throw new NotFoundException();
      if (existing.debtAmountUzs <= 0) {
        throw new BadRequestException("Bu qabulda qarz yo'q.");
      }
      const amount = input.amountUzs ?? existing.debtAmountUzs;
      if (amount <= 0) {
        throw new BadRequestException("To'lov summasi noto'g'ri.");
      }
      if (amount > existing.debtAmountUzs) {
        throw new BadRequestException("To'lov qarzdan katta.");
      }
      const row = await tx.appointment.update({
        where: { id },
        data: {
          paidAmountUzs: existing.paidAmountUzs + amount,
          debtAmountUzs: existing.debtAmountUzs - amount,
        },
        include: {
          patient: { select: { fullName: true } },
          service: { select: { name: true, durationMinutes: true } },
        },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId,
          action: "appointment.settle_debt",
          entityType: "appointment",
          entityId: id,
          metadata: { amountUzs: amount },
        },
      });
      return mapAppointment(row as AppointmentRow);
    });
  }

  today(clinicId: string): Promise<TodayDashboardResponse> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const date = tashkentYmd();
      const from = tashkentDateTime(date, "00:00");
      const to = tashkentDateTime(date, "23:59");
      const [rows, clinic, hours, services] = await Promise.all([
        tx.appointment.findMany({
          where: {
            clinicId,
            startsAt: { gte: from, lte: to },
          },
          include: {
            patient: { select: { fullName: true } },
            service: { select: { name: true, durationMinutes: true } },
          },
          orderBy: { startsAt: "asc" },
        }),
        tx.clinic.findFirst({ where: { id: clinicId } }),
        tx.workingHours.findMany({ where: { clinicId } }),
        tx.service.findMany({
          where: { clinicId, isActive: true },
          orderBy: { sortOrder: "asc" },
        }),
      ]);

      const now = new Date();
      const appointments = rows.map((row) => mapAppointment(row as AppointmentRow, now));
      const completed = appointments.filter((a) => a.status === "keldi").length;
      const waiting = appointments.filter(
        (a) => a.status === "kutilmoqda" || a.status === "tasdiqlangan" || a.status === "yangi",
      ).length;
      const noShow = appointments.filter((a) => a.status === "kelmadi").length;
      const cancelled = appointments.filter((a) => a.status === "bekor").length;

      const primaryService = services[0];
      let freeSlots = 0;
      if (clinic && primaryService) {
        const busy: BusyInterval[] = rows
          .filter((r) => ACTIVE_STATUSES.includes(r.status as (typeof ACTIVE_STATUSES)[number]))
          .map((row) => {
            const startMs = row.startsAt.getTime();
            const duration =
              row.service?.durationMinutes ??
              Math.max(
                1,
                Math.round(((row.endsAt?.getTime() ?? startMs) - startMs) / 60_000),
              );
            const endMs =
              (row.endsAt?.getTime() ?? startMs + duration * 60_000) +
              (row.bufferMinutes || clinic.slotBufferMinutes) * 60_000;
            return { startMs, endMs };
          });
        freeSlots = generateSlots({
          dateYmd: date,
          durationMinutes: primaryService.durationMinutes,
          bufferMinutes: clinic.slotBufferMinutes,
          workingHours: hours.map((h) => ({
            weekday: h.weekday,
            isOpen: h.isOpen,
            startTime: h.startTime,
            endTime: h.endTime,
            breaks: (Array.isArray(h.breaks) ? h.breaks : []) as Array<{
              start: string;
              end: string;
            }>,
          })),
          busy,
        }).length;
      }

      const handedOff = await tx.conversation.findMany({
        where: { clinicId, status: "handed_off" },
        include: {
          patient: { select: { fullName: true } },
          messages: {
            orderBy: { createdAt: "desc" },
            take: 3,
            select: { body: true, metadata: true },
          },
        },
        orderBy: { lastMessageAt: "desc" },
        take: 10,
      });

      return {
        date,
        timezone: "Asia/Tashkent" as const,
        kpis: {
          totalToday: appointments.filter((a) => a.status !== "bekor").length,
          freeSlots,
          completed,
          waiting,
          noShow,
          cancelled,
        },
        appointments,
        handedOffConversations: handedOff.map((c) => {
          const emergencyFlagged = c.messages.some((m) => {
            const meta = m.metadata as { emergency?: boolean } | null;
            return meta?.emergency === true;
          });
          return {
            id: c.id,
            patientName: c.patient?.fullName ?? c.externalUserName,
            preview: c.messages[0]?.body ?? null,
            handoffReason: c.handoffReason,
            lastMessageAt: c.lastMessageAt?.toISOString() ?? null,
            unreadCount: c.unreadCount,
            emergencyFlagged,
          };
        }),
      };
    });
  }
}

export type { AppointmentUiStatus };
export { addMinutesIso };
