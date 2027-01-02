import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { Queue } from "bullmq";
import { withClinic, type PrismaClient } from "@shifoai/db";
import type { AdminRetryJobRequest, AdminSystemStatus } from "@shifoai/schemas";
import { PRISMA } from "../common/prisma.module.js";
import { redisConnectionFromEnv } from "../modules/notifications/doctor-notification.queue.js";
import { sanitizeAdminErrorSummary } from "./pii.js";
import { SystemEventsService } from "./system-events.service.js";

const QUEUE_NAMES = [
  "ai",
  "channel-outbound",
  "reminders",
  "imports",
  "stt",
  "doctor-notifications",
  "doctor-bot-inbound",
  "doctor-digests",
] as const;

type EventRow = {
  id: string;
  clinic_id: string | null;
  clinic_name: string | null;
  source: string;
  status: string;
  error_code: string | null;
  summary: string;
  retryable: boolean;
  queue_name: string | null;
  job_id: string | null;
  created_at: Date;
};

type AuditRow = {
  id: string;
  created_at: Date;
  actor_id: string | null;
  actor_name: string | null;
  clinic_id: string | null;
  clinic_name: string | null;
  action: string;
  reason: string;
};

@Injectable()
export class AdminSystemService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly events: SystemEventsService,
  ) {}

  async status(): Promise<AdminSystemStatus> {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const webhook = (
      await this.prisma.$queryRaw<Array<{ total: bigint; success: bigint }>>`
        SELECT * FROM admin_webhook_stats(${since})
      `
    )[0];
    const errors = (
      await this.prisma.$queryRaw<Array<{ errors: bigint; retried: bigint }>>`
        SELECT * FROM admin_error_stats(${since})
      `
    )[0];
    const aiErrors = (
      await this.prisma.$queryRaw<Array<{ admin_ai_error_count: bigint }>>`
        SELECT admin_ai_error_count(${since})
      `
    )[0];
    const recentErrors = await this.prisma.$queryRaw<EventRow[]>`
      SELECT * FROM admin_list_system_events(${since}, ${20})
    `;
    const recentAudit = await this.prisma.$queryRaw<AuditRow[]>`
      SELECT * FROM admin_list_support_audit(${20})
    `;
    const queues = await this.queueCounts();
    const instagram = await this.instagramPoll();
    const total = Number(webhook?.total ?? 0);
    const success = Number(webhook?.success ?? 0);
    return {
      updatedAt: new Date().toISOString(),
      telegramWebhook: {
        successPct: total === 0 ? 100 : Math.round((success / total) * 1000) / 10,
        connected: total === 0 || success / total >= 0.95,
      },
      queues,
      errors24h: {
        count: Number(errors?.errors ?? 0),
        retried: Number(errors?.retried ?? 0),
      },
      aiErrors24h: Number(aiErrors?.admin_ai_error_count ?? 0),
      instagramPoll: instagram,
      recentErrors: recentErrors
        .filter((row) => row.status !== "success")
        .map((row) => ({
          id: row.id,
          createdAt: row.created_at.toISOString(),
          source: row.source,
          clinicName: row.clinic_name,
          summary: sanitizeAdminErrorSummary(row.summary || row.error_code),
          status: row.status,
          retryable: row.retryable,
          queueName: row.queue_name,
          jobId: row.job_id,
        })),
      recentAudit: recentAudit.map((row) => ({
        id: row.id,
        createdAt: row.created_at.toISOString(),
        adminName: row.actor_name || "Super admin",
        clinicName: row.clinic_name,
        action: row.action,
        reason: row.reason,
      })),
    };
  }

  async retry(input: AdminRetryJobRequest): Promise<{ ok: true }> {
    if (!QUEUE_NAMES.includes(input.queueName as (typeof QUEUE_NAMES)[number])) {
      throw new NotFoundException("Navbat topilmadi");
    }
    const queue = new Queue(input.queueName, { connection: redisConnectionFromEnv() });
    try {
      const job = await queue.getJob(input.jobId);
      if (!job) {
        throw new NotFoundException("Job topilmadi");
      }
      await job.retry();
      await this.events.record({
        source: `bullmq:${input.queueName}`,
        status: "retried",
        summary: "Job retried from admin panel",
        retryable: false,
        queueName: input.queueName,
        jobId: input.jobId,
      });
      return { ok: true };
    } finally {
      await queue.close();
    }
  }

  private async queueCounts(): Promise<{ waiting: number; failed: number }> {
    let waiting = 0;
    let failed = 0;
    for (const name of QUEUE_NAMES) {
      const queue = new Queue(name, { connection: redisConnectionFromEnv() });
      try {
        const counts = await queue.getJobCounts("waiting", "failed", "delayed");
        waiting += (counts.waiting ?? 0) + (counts.delayed ?? 0);
        failed += counts.failed ?? 0;
      } catch {
        // Redis may be unavailable in unit tests.
      } finally {
        await queue.close().catch(() => undefined);
      }
    }
    return { waiting, failed };
  }

  private async instagramPoll(): Promise<AdminSystemStatus["instagramPoll"]> {
    const enabled = process.env["INSTAGRAM_POLL_ENABLED"] !== "false";
    const ids = await this.prisma.$queryRaw<Array<{ clinic_id: string }>>`
      SELECT clinic_id FROM list_clinic_ids()
    `;
    let connectedClinics = 0;
    let lastWebhookAt: Date | null = null;
    for (const row of ids) {
      const connection = await withClinic(this.prisma, row.clinic_id, (tx) =>
        tx.instagramConnection.findUnique({
          where: { clinicId: row.clinic_id },
          select: { status: true, lastWebhookAt: true },
        }),
      );
      if (connection?.status === "connected") {
        connectedClinics += 1;
      }
      if (connection?.lastWebhookAt && (!lastWebhookAt || connection.lastWebhookAt > lastWebhookAt)) {
        lastWebhookAt = connection.lastWebhookAt;
      }
    }
    return {
      enabled,
      connectedClinics,
      lastWebhookAt: lastWebhookAt?.toISOString() ?? null,
    };
  }
}
