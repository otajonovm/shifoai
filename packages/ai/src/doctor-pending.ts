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
  state?: "pending" | "executing" | "succeeded" | "failed" | "expired" | "cancelled";
  errorMessage?: string;
  executedAt?: Date;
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
  consume(clinicId: string, id: string, now?: Date): Promise<DoctorPendingRecord | null>;
  complete(
    clinicId: string,
    id: string,
    state: "succeeded" | "failed" | "cancelled",
    errorMessage?: string,
  ): Promise<void>;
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
      state: "pending",
    };
    this.rows.set(record.id, record);
    return record;
  }

  async get(clinicId: string, id: string): Promise<DoctorPendingRecord | null> {
    const row = this.rows.get(id);
    if (!row || row.clinicId !== clinicId) return null;
    return row;
  }

  async consume(clinicId: string, id: string, now = new Date()): Promise<DoctorPendingRecord | null> {
    const row = this.rows.get(id);
    if (!row || row.clinicId !== clinicId) return null;
    if (row.consumedAt || row.expiresAt.getTime() <= now.getTime()) return null;
    const consumed = { ...row, consumedAt: now, state: "executing" as const };
    this.rows.set(id, consumed);
    return consumed;
  }

  async complete(
    clinicId: string,
    id: string,
    state: "succeeded" | "failed" | "cancelled",
    errorMessage?: string,
  ): Promise<void> {
    const row = this.rows.get(id);
    if (!row || row.clinicId !== clinicId) return;
    this.rows.set(id, {
      ...row,
      state,
      errorMessage,
      executedAt: new Date(),
    });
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
        state: row.state as DoctorPendingRecord["state"],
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

  async consume(clinicId: string, id: string, now = new Date()): Promise<DoctorPendingRecord | null> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const updated = await tx.doctorBotPendingAction.updateMany({
        where: {
          id,
          clinicId,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now, state: "executing", executedAt: now },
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
        state: row.state as DoctorPendingRecord["state"],
      };
    });
  }

  async complete(
    clinicId: string,
    id: string,
    state: "succeeded" | "failed" | "cancelled",
    errorMessage?: string,
  ): Promise<void> {
    await withClinic(this.prisma, clinicId, async (tx) => {
      await tx.doctorBotPendingAction.updateMany({
        where: { id, clinicId },
        data: {
          state,
          errorMessage: errorMessage ?? null,
          executedAt: new Date(),
        },
      });
    });
  }
}
