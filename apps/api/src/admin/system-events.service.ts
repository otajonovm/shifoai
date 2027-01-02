import { Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@shifoai/db";
import { PRISMA } from "../common/prisma.module.js";
import { sanitizeAdminErrorSummary } from "./pii.js";

@Injectable()
export class SystemEventsService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async record(input: {
    clinicId?: string | null;
    source: string;
    status: "success" | "error" | "failed" | "retried";
    errorCode?: string | null;
    summary: string;
    retryable?: boolean;
    queueName?: string | null;
    jobId?: string | null;
  }): Promise<void> {
    try {
      await this.prisma.$executeRaw`
        SELECT admin_insert_system_event(
          ${randomUUID()},
          ${input.clinicId ?? null},
          ${input.source},
          ${input.status},
          ${input.errorCode ?? null},
          ${sanitizeAdminErrorSummary(input.summary)},
          ${input.retryable ?? false},
          ${input.queueName ?? null},
          ${input.jobId ?? null}
        )
      `;
    } catch {
      // Never fail the request path because metrics could not be stored.
    }
  }
}
