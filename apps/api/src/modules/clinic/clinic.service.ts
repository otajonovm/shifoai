import {
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { withClinic, type PrismaClient } from "@shifoai/db";
import {
  workingHoursUpdateSchema,
  type ClinicSettings,
  type ClinicSettingsUpdate,
  type Service,
  type ServiceCreate,
  type ServiceUpdate,
  type WorkingHoursDay,
  type WorkingHoursList,
  type WorkingHoursUpdate,
} from "@shifoai/schemas";
import { PRISMA } from "../../common/prisma.module.js";

function mapService(row: {
  id: string;
  clinicId: string;
  name: string;
  durationMinutes: number;
  priceUzs: number;
  isActive: boolean;
  sortOrder: number;
}): Service {
  return {
    id: row.id,
    clinicId: row.clinicId,
    name: row.name,
    durationMinutes: row.durationMinutes,
    priceUzs: row.priceUzs,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
  };
}

function mapHours(row: {
  weekday: number;
  isOpen: boolean;
  startTime: string | null;
  endTime: string | null;
  breaks: unknown;
}): WorkingHoursDay {
  const breaks = Array.isArray(row.breaks) ? row.breaks : [];
  return {
    weekday: row.weekday,
    isOpen: row.isOpen,
    startTime: row.startTime,
    endTime: row.endTime,
    breaks: breaks as WorkingHoursDay["breaks"],
  };
}

@Injectable()
export class ClinicService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  getSettings(clinicId: string): Promise<ClinicSettings> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const clinic = await tx.clinic.findUnique({ where: { id: clinicId } });
      if (!clinic) {
        throw new NotFoundException();
      }
      return {
        id: clinic.id,
        name: clinic.name,
        doctorName: clinic.doctorName,
        phoneE164: clinic.phoneE164,
        address: clinic.address,
        slotBufferMinutes: clinic.slotBufferMinutes,
        timezone: "Asia/Tashkent" as const,
      };
    });
  }

  updateSettings(
    clinicId: string,
    actorId: string,
    input: ClinicSettingsUpdate,
  ): Promise<ClinicSettings> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const clinic = await tx.clinic.update({
        where: { id: clinicId },
        data: {
          name: input.name,
          doctorName: input.doctorName,
          phoneE164: input.phoneE164,
          address: input.address,
          slotBufferMinutes: input.slotBufferMinutes,
          timezone: "Asia/Tashkent",
        },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId,
          action: "clinic.settings.update",
          entityType: "clinic",
          entityId: clinicId,
        },
      });
      return {
        id: clinic.id,
        name: clinic.name,
        doctorName: clinic.doctorName,
        phoneE164: clinic.phoneE164,
        address: clinic.address,
        slotBufferMinutes: clinic.slotBufferMinutes,
        timezone: "Asia/Tashkent" as const,
      };
    });
  }

  listServices(clinicId: string): Promise<Service[]> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const rows = await tx.service.findMany({
        where: { clinicId },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      });
      return rows.map(mapService);
    });
  }

  createService(clinicId: string, actorId: string, input: ServiceCreate): Promise<Service> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const row = await tx.service.create({
        data: {
          clinicId,
          name: input.name,
          durationMinutes: input.durationMinutes,
          priceUzs: input.priceUzs,
          isActive: input.isActive,
          sortOrder: input.sortOrder,
        },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId,
          action: "clinic.service.create",
          entityType: "service",
          entityId: row.id,
        },
      });
      return mapService(row);
    });
  }

  updateService(
    clinicId: string,
    actorId: string,
    serviceId: string,
    input: ServiceUpdate,
  ): Promise<Service> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const existing = await tx.service.findFirst({
        where: { id: serviceId, clinicId },
      });
      if (!existing) {
        throw new NotFoundException();
      }
      const row = await tx.service.update({
        where: { id: serviceId },
        data: {
          name: input.name,
          durationMinutes: input.durationMinutes,
          priceUzs: input.priceUzs,
          isActive: input.isActive,
          sortOrder: input.sortOrder,
        },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId,
          action: "clinic.service.update",
          entityType: "service",
          entityId: row.id,
        },
      });
      return mapService(row);
    });
  }

  deleteService(
    clinicId: string,
    actorId: string,
    serviceId: string,
  ): Promise<{ ok: true }> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const existing = await tx.service.findFirst({
        where: { id: serviceId, clinicId },
      });
      if (!existing) {
        throw new NotFoundException();
      }
      await tx.service.delete({ where: { id: serviceId } });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId,
          action: "clinic.service.delete",
          entityType: "service",
          entityId: serviceId,
        },
      });
      return { ok: true as const };
    });
  }

  getWorkingHours(clinicId: string): Promise<WorkingHoursList> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const rows = await tx.workingHours.findMany({
        where: { clinicId },
        orderBy: { weekday: "asc" },
      });
      return { days: rows.map(mapHours) };
    });
  }

  updateWorkingHours(
    clinicId: string,
    actorId: string,
    input: WorkingHoursUpdate,
  ): Promise<WorkingHoursList> {
    const validated = workingHoursUpdateSchema.parse(input);
    return withClinic(this.prisma, clinicId, async (tx) => {
      for (const day of validated.days) {
        await tx.workingHours.upsert({
          where: {
            clinicId_weekday: {
              clinicId,
              weekday: day.weekday,
            },
          },
          create: {
            clinicId,
            weekday: day.weekday,
            isOpen: day.isOpen,
            startTime: day.startTime,
            endTime: day.endTime,
            breaks: day.breaks,
          },
          update: {
            isOpen: day.isOpen,
            startTime: day.startTime,
            endTime: day.endTime,
            breaks: day.breaks,
          },
        });
      }
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId,
          action: "clinic.working_hours.update",
          entityType: "working_hours",
          entityId: clinicId,
        },
      });
      const rows = await tx.workingHours.findMany({
        where: { clinicId },
        orderBy: { weekday: "asc" },
      });
      return { days: rows.map(mapHours) };
    });
  }
}
