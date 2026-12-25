import type { ReportsSummary } from "@shifoai/schemas";
import { eachYmd, ymdFromDate } from "./reports.period.js";

export interface ReportAppointmentRow {
  id: string;
  clinicId: string;
  patientId: string;
  startsAt: Date;
  status: "scheduled" | "confirmed" | "completed" | "cancelled" | "no_show";
  source: string;
  paidAmountUzs: number;
  debtAmountUzs: number;
  patient: { fullName: string; phoneE164: string | null };
  service: { id: string; name: string } | null;
}

export function aggregateReports(input: {
  clinicId: string;
  period: ReportsSummary["period"];
  from: string;
  to: string;
  periodRows: ReportAppointmentRow[];
  debtorRows: ReportAppointmentRow[];
}): ReportsSummary {
  const rows = input.periodRows.filter((row) => row.clinicId === input.clinicId);
  const debtorsSource = input.debtorRows.filter(
    (row) => row.clinicId === input.clinicId && row.debtAmountUzs > 0 && row.status !== "cancelled",
  );

  const counts = {
    total: rows.length,
    completed: rows.filter((row) => row.status === "completed").length,
    confirmed: rows.filter((row) => row.status === "confirmed").length,
    pending: rows.filter((row) => row.status === "scheduled").length,
    cancelled: rows.filter((row) => row.status === "cancelled").length,
    noShow: rows.filter((row) => row.status === "no_show").length,
    aiBooked: rows.filter((row) => row.source !== "manual").length,
    manual: rows.filter((row) => row.source === "manual").length,
  };

  const totalPaidUzs = rows.reduce((sum, row) => sum + Math.max(0, row.paidAmountUzs), 0);
  const totalDebtUzs = rows.reduce((sum, row) => sum + Math.max(0, row.debtAmountUzs), 0);
  const billedVisits = rows.filter((row) => row.paidAmountUzs + row.debtAmountUzs > 0).length;
  const closed = counts.completed + counts.noShow;
  const completionRate = closed > 0 ? counts.completed / closed : 0;

  const dailyMap = new Map(
    eachYmd(input.from, input.to).map((date) => [
      date,
      { date, paidUzs: 0, debtUzs: 0, appointments: 0, completed: 0 },
    ]),
  );
  for (const row of rows) {
    const date = ymdFromDate(row.startsAt);
    const point = dailyMap.get(date);
    if (!point) continue;
    point.appointments += 1;
    point.paidUzs += Math.max(0, row.paidAmountUzs);
    point.debtUzs += Math.max(0, row.debtAmountUzs);
    if (row.status === "completed") point.completed += 1;
  }

  const serviceMap = new Map<
    string,
    { serviceId: string | null; serviceName: string; completedCount: number; paidUzs: number }
  >();
  for (const row of rows) {
    if (row.status !== "completed") continue;
    const key = row.service?.id ?? "none";
    const current = serviceMap.get(key) ?? {
      serviceId: row.service?.id ?? null,
      serviceName: row.service?.name ?? "Xizmat",
      completedCount: 0,
      paidUzs: 0,
    };
    current.completedCount += 1;
    current.paidUzs += Math.max(0, row.paidAmountUzs);
    serviceMap.set(key, current);
  }

  return {
    period: input.period,
    from: input.from,
    to: input.to,
    timezone: "Asia/Tashkent",
    totalPaidUzs,
    totalDebtUzs,
    totalBilledUzs: totalPaidUzs + totalDebtUzs,
    averageCheckUzs: billedVisits > 0 ? Math.round(totalPaidUzs / billedVisits) : 0,
    completionRate,
    counts,
    daily: [...dailyMap.values()],
    topServices: [...serviceMap.values()].sort((a, b) => b.paidUzs - a.paidUzs || b.completedCount - a.completedCount),
    debtors: debtorsSource
      .slice()
      .sort((a, b) => b.debtAmountUzs - a.debtAmountUzs)
      .map((row) => ({
        patientId: row.patientId,
        patientName: row.patient.fullName,
        phoneE164: row.patient.phoneE164,
        appointmentId: row.id,
        startAt: row.startsAt.toISOString(),
        serviceName: row.service?.name ?? null,
        debtAmountUzs: row.debtAmountUzs,
        paidAmountUzs: row.paidAmountUzs,
      })),
  };
}
