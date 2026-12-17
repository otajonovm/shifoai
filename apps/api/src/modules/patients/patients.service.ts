import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { withClinic, type PrismaClient } from "@shifoai/db";
import type {
  Patient,
  PatientCreate,
  PatientDetail,
  PatientListQuery,
  PatientListResponse,
  PatientNote,
  PatientUpdate,
} from "@shifoai/schemas";
import { PRISMA } from "../../common/prisma.module.js";

type PatientRow = {
  id: string;
  clinicId: string;
  branchId: string | null;
  fullName: string;
  phoneE164: string | null;
  birthYear: number | null;
  gender: string | null;
  allergies: string | null;
  medicalNotes: string | null;
  familyRelation: string | null;
  mergedIntoId: string | null;
  mergedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  _count?: { notes: number };
};

function mapPatient(row: PatientRow): Patient {
  return {
    id: row.id,
    clinicId: row.clinicId,
    branchId: row.branchId,
    fullName: row.fullName,
    phoneE164: row.phoneE164,
    birthYear: row.birthYear,
    gender: (row.gender as Patient["gender"]) ?? null,
    allergies: row.allergies,
    medicalNotes: row.medicalNotes,
    familyRelation: row.familyRelation,
    mergedIntoId: row.mergedIntoId,
    mergedAt: row.mergedAt ? row.mergedAt.toISOString() : null,
    notesCount: row._count?.notes ?? 0,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function normalizeUzPhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, "");
  if (digits.startsWith("+998") && digits.length === 13) {
    return digits;
  }
  if (digits.startsWith("998") && digits.length === 12) {
    return `+${digits}`;
  }
  if (digits.startsWith("0") && digits.length === 10) {
    return `+998${digits.slice(1)}`;
  }
  if (/^\d{9}$/.test(digits)) {
    return `+998${digits}`;
  }
  return digits.startsWith("+") ? digits : `+${digits}`;
}

@Injectable()
export class PatientsService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  list(clinicId: string, query: PatientListQuery): Promise<PatientListResponse> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const where: Record<string, unknown> = {
        clinicId,
        mergedIntoId: null,
      };

      const q = query.q.trim();
      if (q) {
        where.OR = [
          { fullName: { contains: q, mode: "insensitive" } },
          { phoneE164: { contains: q.replace(/[^\d+]/g, ""), mode: "insensitive" } },
        ];
      }

      if (query.filter === "recent") {
        const since = new Date();
        since.setDate(since.getDate() - 30);
        where.createdAt = { gte: since };
      } else if (query.filter === "with_notes") {
        where.notes = { some: {} };
      } else if (query.filter === "family") {
        where.AND = [
          ...(Array.isArray(where.AND) ? where.AND : []),
          {
            OR: [
              { familyRelation: { not: null } },
              {
                phoneE164: { not: null },
                // Family share: at least one sibling with same phone will be filtered in post-pass
              },
            ],
          },
        ];
      }

      const rows = await tx.patient.findMany({
        where,
        include: { _count: { select: { notes: true } } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: query.limit + 40,
      });

      let items = rows.map(mapPatient);

      if (query.filter === "family") {
        const phones = new Map<string, number>();
        for (const item of items) {
          if (!item.phoneE164) continue;
          phones.set(item.phoneE164, (phones.get(item.phoneE164) ?? 0) + 1);
        }
        // Also count DB siblings not in page
        const phoneList = [...phones.keys()];
        if (phoneList.length) {
          const siblingCounts = await tx.patient.groupBy({
            by: ["phoneE164"],
            where: {
              clinicId,
              mergedIntoId: null,
              phoneE164: { in: phoneList },
            },
            _count: { _all: true },
          });
          for (const row of siblingCounts) {
            if (row.phoneE164) {
              phones.set(row.phoneE164, row._count._all);
            }
          }
        }
        items = items.filter(
          (item) =>
            (item.familyRelation && item.familyRelation !== "O'zi") ||
            (item.phoneE164 !== null && (phones.get(item.phoneE164) ?? 0) > 1),
        );
      }

      if (query.cursor) {
        const idx = items.findIndex((item) => item.id === query.cursor);
        if (idx >= 0) {
          items = items.slice(idx + 1);
        }
      }

      const page = items.slice(0, query.limit);
      const total = await tx.patient.count({
        where: {
          clinicId,
          mergedIntoId: null,
          ...(q
            ? {
                OR: [
                  { fullName: { contains: q, mode: "insensitive" } },
                  {
                    phoneE164: {
                      contains: q.replace(/[^\d+]/g, ""),
                      mode: "insensitive",
                    },
                  },
                ],
              }
            : {}),
          ...(query.filter === "recent"
            ? {
                createdAt: {
                  gte: (() => {
                    const since = new Date();
                    since.setDate(since.getDate() - 30);
                    return since;
                  })(),
                },
              }
            : {}),
          ...(query.filter === "with_notes" ? { notes: { some: {} } } : {}),
        },
      });

      return {
        items: page,
        nextCursor: items.length > query.limit ? page[page.length - 1]?.id ?? null : null,
        total: query.filter === "family" ? page.length : total,
      };
    });
  }

  getById(clinicId: string, patientId: string): Promise<PatientDetail> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const row = await tx.patient.findFirst({
        where: { id: patientId, clinicId, mergedIntoId: null },
        include: { _count: { select: { notes: true } } },
      });
      if (!row) {
        throw new NotFoundException();
      }

      const notes = await tx.patientNote.findMany({
        where: { clinicId, patientId },
        orderBy: { createdAt: "desc" },
      });
      const authorIds = [...new Set(notes.map((n) => n.authorId))];
      const authors = authorIds.length
        ? await tx.user.findMany({
            where: { clinicId, id: { in: authorIds } },
            select: { id: true, fullName: true },
          })
        : [];
      const authorMap = new Map(authors.map((a) => [a.id, a.fullName]));

      let familyMembers: Patient[] = [];
      if (row.phoneE164) {
        const siblings = await tx.patient.findMany({
          where: {
            clinicId,
            mergedIntoId: null,
            phoneE164: row.phoneE164,
            id: { not: row.id },
          },
          include: { _count: { select: { notes: true } } },
          orderBy: { fullName: "asc" },
        });
        familyMembers = siblings.map(mapPatient);
      }

      const mappedNotes: PatientNote[] = notes.map((note) => ({
        id: note.id,
        clinicId: note.clinicId,
        patientId: note.patientId,
        authorId: note.authorId,
        authorName: authorMap.get(note.authorId) ?? "Shifokor",
        body: note.body,
        createdAt: note.createdAt.toISOString(),
      }));

      return {
        ...mapPatient(row),
        notes: mappedNotes,
        familyMembers,
      };
    });
  }

  create(
    clinicId: string,
    actorId: string,
    input: PatientCreate,
  ): Promise<Patient> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const phoneE164 = normalizeUzPhone(input.phoneE164);
      const existing = await tx.patient.findMany({
        where: { clinicId, phoneE164, mergedIntoId: null },
        include: { _count: { select: { notes: true } } },
      });
      if (existing.length > 0 && !input.allowFamilyDuplicate) {
        throw new ConflictException({
          code: "DUPLICATE_PHONE",
          existingPatients: existing.map(mapPatient),
        });
      }

      const row = await tx.patient.create({
        data: {
          clinicId,
          branchId: input.branchId ?? null,
          fullName: input.fullName.trim(),
          phoneE164,
          birthYear: input.birthYear ?? null,
          gender: input.gender ?? null,
          allergies: input.allergies ?? null,
          medicalNotes: input.medicalNotes ?? null,
          familyRelation: input.familyRelation ?? (input.allowFamilyDuplicate ? "Boshqa" : "O'zi"),
        },
        include: { _count: { select: { notes: true } } },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId,
          action: "patient.create",
          entityType: "patient",
          entityId: row.id,
        },
      });
      return mapPatient(row);
    });
  }

  update(
    clinicId: string,
    actorId: string,
    patientId: string,
    input: PatientUpdate,
  ): Promise<Patient> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const existing = await tx.patient.findFirst({
        where: { id: patientId, clinicId, mergedIntoId: null },
      });
      if (!existing) {
        throw new NotFoundException();
      }
      const row = await tx.patient.update({
        where: { id: patientId },
        data: {
          fullName: input.fullName?.trim(),
          phoneE164: input.phoneE164 ? normalizeUzPhone(input.phoneE164) : undefined,
          birthYear: input.birthYear,
          gender: input.gender,
          allergies: input.allergies,
          medicalNotes: input.medicalNotes,
          familyRelation: input.familyRelation,
          branchId: input.branchId,
        },
        include: { _count: { select: { notes: true } } },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId,
          action: "patient.update",
          entityType: "patient",
          entityId: patientId,
        },
      });
      return mapPatient(row);
    });
  }

  merge(
    clinicId: string,
    actorId: string,
    sourcePatientId: string,
    targetPatientId: string,
  ): Promise<Patient> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      if (sourcePatientId === targetPatientId) {
        throw new ConflictException("Bir xil bemorni o'ziga birlashtirib bo'lmaydi.");
      }
      const [source, target] = await Promise.all([
        tx.patient.findFirst({
          where: { id: sourcePatientId, clinicId, mergedIntoId: null },
        }),
        tx.patient.findFirst({
          where: { id: targetPatientId, clinicId, mergedIntoId: null },
          include: { _count: { select: { notes: true } } },
        }),
      ]);
      if (!source || !target) {
        throw new NotFoundException();
      }
      await tx.patient.update({
        where: { id: sourcePatientId },
        data: { mergedIntoId: targetPatientId, mergedAt: new Date() },
      });
      await tx.patientNote.updateMany({
        where: { clinicId, patientId: sourcePatientId },
        data: { patientId: targetPatientId },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId,
          action: "patient.merge",
          entityType: "patient",
          entityId: sourcePatientId,
          metadata: { targetPatientId },
        },
      });
      const refreshed = await tx.patient.findFirstOrThrow({
        where: { id: targetPatientId },
        include: { _count: { select: { notes: true } } },
      });
      return mapPatient(refreshed);
    });
  }

  addNote(
    clinicId: string,
    actorId: string,
    patientId: string,
    body: string,
  ): Promise<PatientNote> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const patient = await tx.patient.findFirst({
        where: { id: patientId, clinicId, mergedIntoId: null },
      });
      if (!patient) {
        throw new NotFoundException();
      }
      const note = await tx.patientNote.create({
        data: {
          clinicId,
          patientId,
          authorId: actorId,
          body: body.trim(),
        },
      });
      const author = await tx.user.findFirst({
        where: { id: actorId, clinicId },
        select: { fullName: true },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId,
          action: "patient.note.create",
          entityType: "patient_note",
          entityId: note.id,
        },
      });
      return {
        id: note.id,
        clinicId: note.clinicId,
        patientId: note.patientId,
        authorId: note.authorId,
        authorName: author?.fullName ?? "Shifokor",
        body: note.body,
        createdAt: note.createdAt.toISOString(),
      };
    });
  }

  deleteNote(
    clinicId: string,
    actorId: string,
    patientId: string,
    noteId: string,
  ): Promise<{ ok: true }> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const note = await tx.patientNote.findFirst({
        where: { id: noteId, clinicId, patientId },
      });
      if (!note) {
        throw new NotFoundException();
      }
      await tx.patientNote.delete({ where: { id: noteId } });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId,
          action: "patient.note.delete",
          entityType: "patient_note",
          entityId: noteId,
        },
      });
      return { ok: true as const };
    });
  }
}
