import { randomBytes } from "node:crypto";
import { withClinic, type PrismaClient } from "@shifoai/db";
import {
  doctorPendingPayloadSchema,
  type DoctorPendingPayload,
} from "@shifoai/schemas";

export const DOCTOR_PENDING_TTL_MS = 15 * 60 * 1000;

export interface DoctorPendingRecord {
  id: string;
  clinicId: string;
  userId: string;
  telegramUserId: number;
  telegramChatId: string;
  payload: DoctorPendingPayload;
  expiresAt: Date;
  consumedAt: Date | null;
}

export interface DoctorPendingStore {
  create(input: {
    clinicId: string;
    userId: string;
    telegramUserId: number;
    telegramChatId: string;
    payload: DoctorPendingPayload;
    now?: Date;
  }): Promise<DoctorPendingRecord>;
  get(clinicId: string, id: string): Promise<DoctorPendingRecord | null>;
  findLatestClarification(input: {
    clinicId: string;
    userId: string;
    telegramUserId: number;
    telegramChatId: string;
    now?: Date;
  }): Promise<DoctorPendingRecord | null>;
  consume(clinicId: string, id: string, now?: Date): Promise<DoctorPendingRecord | null>;
}

function newPendingId(): string {
  return `p${randomBytes(12).toString("hex")}`;
}

function parsePayload(raw: unknown): DoctorPendingPayload | null {
  const parsed = doctorPendingPayloadSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export class MemoryDoctorPendingStore implements DoctorPendingStore {
  private readonly rows = new Map<string, DoctorPendingRecord>();

  async create(input: {
    clinicId: string;
    userId: string;
    telegramUserId: number;
    telegramChatId: string;
    payload: DoctorPendingPayload;
    now?: Date;
  }): Promise<DoctorPendingRecord> {
    const now = input.now ?? new Date();
    const record: DoctorPendingRecord = {
      id: newPendingId(),
      clinicId: input.clinicId,
      userId: input.userId,
      telegramUserId: input.telegramUserId,
      telegramChatId: input.telegramChatId,
      payload: input.payload,
      expiresAt: new Date(now.getTime() + DOCTOR_PENDING_TTL_MS),
      consumedAt: null,
    };
    this.rows.set(record.id, record);
    return record;
  }

  async get(clinicId: string, id: string): Promise<DoctorPendingRecord | null> {
    const row = this.rows.get(id);
    if (!row || row.clinicId !== clinicId) return null;
    return row;
  }

  async findLatestClarification(input: {
    clinicId: string;
    userId: string;
    telegramUserId: number;
    telegramChatId: string;
    now?: Date;
  }): Promise<DoctorPendingRecord | null> {
    const now = input.now ?? new Date();
    return (
      [...this.rows.values()]
        .reverse()
        .filter(
          (row) =>
            row.clinicId === input.clinicId &&
            row.userId === input.userId &&
            row.telegramUserId === input.telegramUserId &&
            row.telegramChatId === input.telegramChatId &&
            row.consumedAt === null &&
            row.expiresAt.getTime() > now.getTime() &&
            row.payload.clarification !== undefined,
        )
        .sort((a, b) => b.expiresAt.getTime() - a.expiresAt.getTime())[0] ?? null
    );
  }

  async consume(clinicId: string, id: string, now = new Date()): Promise<DoctorPendingRecord | null> {
    const row = this.rows.get(id);
    if (!row || row.clinicId !== clinicId) return null;
    if (row.consumedAt || row.expiresAt.getTime() <= now.getTime()) return null;
    const consumed = { ...row, consumedAt: now };
    this.rows.set(id, consumed);
    return consumed;
  }
}

export class PrismaDoctorPendingStore implements DoctorPendingStore {
  constructor(private readonly prisma: PrismaClient) {}

  async create(input: {
    clinicId: string;
    userId: string;
    telegramUserId: number;
    telegramChatId: string;
    payload: DoctorPendingPayload;
    now?: Date;
  }): Promise<DoctorPendingRecord> {
    const now = input.now ?? new Date();
    const expiresAt = new Date(now.getTime() + DOCTOR_PENDING_TTL_MS);
    return withClinic(this.prisma, input.clinicId, async (tx) => {
      await tx.doctorBotPendingAction.deleteMany({
        where: { clinicId: input.clinicId, expiresAt: { lt: now } },
      });
      const row = await tx.doctorBotPendingAction.create({
        data: {
          clinicId: input.clinicId,
          userId: input.userId,
          telegramUserId: BigInt(input.telegramUserId),
          telegramChatId: BigInt(input.telegramChatId),
          payload: input.payload,
          expiresAt,
        },
      });
      return {
        id: row.id,
        clinicId: row.clinicId,
        userId: row.userId,
        telegramUserId: Number(row.telegramUserId),
        telegramChatId: String(row.telegramChatId),
        payload: input.payload,
        expiresAt: row.expiresAt,
        consumedAt: row.consumedAt,
      };
    });
  }

  async get(clinicId: string, id: string): Promise<DoctorPendingRecord | null> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const row = await tx.doctorBotPendingAction.findFirst({
        where: { id, clinicId },
      });
      if (!row) return null;
      const payload = parsePayload(row.payload);
      if (!payload) return null;
      return {
        id: row.id,
        clinicId: row.clinicId,
        userId: row.userId,
        telegramUserId: Number(row.telegramUserId),
        telegramChatId: String(row.telegramChatId),
        payload,
        expiresAt: row.expiresAt,
        consumedAt: row.consumedAt,
      };
    });
  }

  async findLatestClarification(input: {
    clinicId: string;
    userId: string;
    telegramUserId: number;
    telegramChatId: string;
    now?: Date;
  }): Promise<DoctorPendingRecord | null> {
    const now = input.now ?? new Date();
    return withClinic(this.prisma, input.clinicId, async (tx) => {
      const rows = await tx.doctorBotPendingAction.findMany({
        where: {
          clinicId: input.clinicId,
          userId: input.userId,
          telegramUserId: BigInt(input.telegramUserId),
          telegramChatId: BigInt(input.telegramChatId),
          consumedAt: null,
          expiresAt: { gt: now },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      });
      for (const row of rows) {
        const payload = parsePayload(row.payload);
        if (!payload?.clarification) continue;
        return {
          id: row.id,
          clinicId: row.clinicId,
          userId: row.userId,
          telegramUserId: Number(row.telegramUserId),
          telegramChatId: String(row.telegramChatId),
          payload,
          expiresAt: row.expiresAt,
          consumedAt: row.consumedAt,
        };
      }
      return null;
    });
  }

  async consume(clinicId: string, id: string, now = new Date()): Promise<DoctorPendingRecord | null> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const updated = await tx.doctorBotPendingAction.updateMany({
        where: {
          id,
          clinicId,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });
      if (updated.count !== 1) return null;
      const row = await tx.doctorBotPendingAction.findFirst({ where: { id, clinicId } });
      if (!row) return null;
      const payload = parsePayload(row.payload);
      if (!payload) return null;
      return {
        id: row.id,
        clinicId: row.clinicId,
        userId: row.userId,
        telegramUserId: Number(row.telegramUserId),
        telegramChatId: String(row.telegramChatId),
        payload,
        expiresAt: row.expiresAt,
        consumedAt: row.consumedAt,
      };
    });
  }
}
