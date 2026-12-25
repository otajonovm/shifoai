import { describe, expect, it } from "vitest";
import { aggregateReports, type ReportAppointmentRow } from "./reports.aggregate.js";
import { resolveReportRange } from "./reports.period.js";

function row(
  partial: Partial<ReportAppointmentRow> & Pick<ReportAppointmentRow, "id" | "clinicId">,
): ReportAppointmentRow {
  return {
    patientId: "p1",
    startsAt: new Date("2026-12-25T05:00:00.000Z"),
    status: "completed",
    source: "manual",
    paidAmountUzs: 0,
    debtAmountUzs: 0,
    patient: { fullName: "Alisher Karimov", phoneE164: "+998901234567" },
    service: { id: "s1", name: "Plomba" },
    ...partial,
  };
}

describe("reports aggregation", () => {
  it("sums paid, debt, billed, and daily points for one clinic", () => {
    const summary = aggregateReports({
      clinicId: "clinic-a",
      period: "today",
      from: "2026-12-25",
      to: "2026-12-25",
      periodRows: [
        row({
          id: "a1",
          clinicId: "clinic-a",
          paidAmountUzs: 450_000,
          debtAmountUzs: 150_000,
        }),
        row({
          id: "a2",
          clinicId: "clinic-a",
          status: "no_show",
          paidAmountUzs: 0,
        }),
        row({
          id: "leak",
          clinicId: "clinic-b",
          paidAmountUzs: 9_000_000,
          debtAmountUzs: 9_000_000,
        }),
      ],
      debtorRows: [
        row({
          id: "a1",
          clinicId: "clinic-a",
          paidAmountUzs: 450_000,
          debtAmountUzs: 150_000,
        }),
        row({
          id: "leak",
          clinicId: "clinic-b",
          debtAmountUzs: 9_000_000,
        }),
      ],
    });

    expect(summary.totalPaidUzs).toBe(450_000);
    expect(summary.totalDebtUzs).toBe(150_000);
    expect(summary.totalBilledUzs).toBe(600_000);
    expect(summary.counts.completed).toBe(1);
    expect(summary.counts.noShow).toBe(1);
    expect(summary.topServices[0]?.serviceName).toBe("Plomba");
    expect(summary.debtors).toHaveLength(1);
    expect(summary.debtors[0]?.appointmentId).toBe("a1");
    expect(summary.daily[0]?.paidUzs).toBe(450_000);
  });

  it("resolves today, week, and month ranges in Tashkent", () => {
    const now = new Date("2026-12-25T06:00:00.000Z");
    expect(resolveReportRange({ period: "today", now })).toEqual({
      period: "today",
      from: "2026-12-25",
      to: "2026-12-25",
    });
    expect(resolveReportRange({ period: "week", now }).from).toBe("2026-12-21");
    expect(resolveReportRange({ period: "month", now })).toMatchObject({
      from: "2026-12-01",
      to: "2026-12-31",
    });
  });
});
