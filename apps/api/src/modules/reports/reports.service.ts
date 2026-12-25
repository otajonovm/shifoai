import { Inject, Injectable } from "@nestjs/common";
import { withClinic, type PrismaClient } from "@shifoai/db";
import type { ReportsSummary, ReportsSummaryQuery } from "@shifoai/schemas";
import { PRISMA } from "../../common/prisma.module.js";
import { aggregateReports, type ReportAppointmentRow } from "./reports.aggregate.js";
import { resolveReportRange, tashkentDateTime } from "./reports.period.js";

@Injectable()
export class ReportsService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  summary(clinicId: string, query: ReportsSummaryQuery): Promise<ReportsSummary> {
    const range = resolveReportRange(query);
    const from = tashkentDateTime(range.from, "00:00");
    const to = new Date(`${range.to}T23:59:59.999+05:00`);
    return withClinic(this.prisma, clinicId, async (tx) => {
      const include = {
        patient: { select: { fullName: true, phoneE164: true } },
        service: { select: { id: true, name: true } },
      } as const;
      const [periodRows, debtorRows] = await Promise.all([
        tx.appointment.findMany({
          where: { clinicId, startsAt: { gte: from, lte: to } },
          include,
          orderBy: { startsAt: "asc" },
        }),
        tx.appointment.findMany({
          where: { clinicId, debtAmountUzs: { gt: 0 }, status: { not: "cancelled" } },
          include,
          orderBy: { startsAt: "desc" },
        }),
      ]);
      return aggregateReports({
        clinicId,
        period: range.period,
        from: range.from,
        to: range.to,
        periodRows: periodRows as ReportAppointmentRow[],
        debtorRows: debtorRows as ReportAppointmentRow[],
      });
    });
  }
}
