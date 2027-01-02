"use client";

import { useCallback, useEffect, useState } from "react";
import type { ReportsPeriod, ReportsSummary } from "@shifoai/schemas";
import { Button, Card } from "@shifoai/ui";
import { AppShell } from "../../../components/app-shell";
import { ReportsSkeleton } from "../../../components/skeletons";
import { FeatureGate } from "../../../components/feature-gate";
import { useToast } from "../../../components/use-toast";
import { formatTashkentDateCompact } from "../../../lib/date-uz";
import { formatUzs } from "../../../lib/format";
import { formatUzPhoneDisplay } from "../../../lib/phone-uz";
import { useAuth } from "../../../lib/auth-context";

const PERIODS: Array<{ id: ReportsPeriod; label: string }> = [
  { id: "today", label: "Bugun" },
  { id: "week", label: "Shu hafta" },
  { id: "month", label: "Shu oy" },
];

function DailyBars({ summary }: { summary: ReportsSummary }) {
  const maxPaid = Math.max(1, ...summary.daily.map((point) => point.paidUzs));
  return (
    <div className="shifo-report-bars" role="img" aria-label="Kunlik tushum">
      {summary.daily.map((point) => (
        <div key={point.date} className="shifo-report-bar">
          <div
            className="shifo-report-bar-fill"
            style={{ height: `${Math.max(6, Math.round((point.paidUzs / maxPaid) * 120))}px` }}
            title={`${point.date}: ${formatUzs(point.paidUzs)}`}
          />
          <span>{point.date.slice(8)}</span>
        </div>
      ))}
    </div>
  );
}

export default function ReportsPage() {
  const { api, loading: authLoading, accessToken } = useAuth();
  const { show, toast } = useToast();
  const [period, setPeriod] = useState<ReportsPeriod>("today");
  const [summary, setSummary] = useState<ReportsSummary | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    setSummary(await api.getReportsSummary({ period }));
  }, [api, period]);

  useEffect(() => {
    if (authLoading || !accessToken) return;
    let cancelled = false;
    void (async () => {
      try {
        const data = await api.getReportsSummary({ period });
        if (!cancelled) setSummary(data);
      } catch {
        if (!cancelled) show("danger", "Hisobotni yuklab bo'lmadi.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, accessToken, api, period, show]);

  async function settle(appointmentId: string): Promise<void> {
    setBusyId(appointmentId);
    try {
      await api.settleAppointmentDebt(appointmentId);
      await reload();
      show("success", "Qarz to'landi.");
    } catch {
      show("danger", "Qarzni yopib bo'lmadi.");
    } finally {
      setBusyId(null);
    }
  }

  const completionPct = Math.round((summary?.completionRate ?? 0) * 100);

  return (
    <AppShell title="Hisobotlar">
      <FeatureGate feature="reports">
      {toast}
      <div className="shifo-stack">
        <div className="shifo-page-head">
          <h2>Hisobotlar</h2>
          <p>Kassa, qarzlar va qabullar · Toshkent (UTC+5)</p>
        </div>

        <div className="shifo-seg" role="tablist" aria-label="Davr">
          {PERIODS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={period === item.id ? "active" : ""}
              onClick={() => setPeriod(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {!summary ? (
          <ReportsSkeleton />
        ) : (
          <>
        <section className="shifo-kpis shifo-report-kpis" aria-label="Hisobot ko'rsatkichlari">
          <Card className="shifo-kpi">
            <span className="shifo-kpi-label">Kassa (tushum)</span>
            <strong>{formatUzs(summary?.totalPaidUzs ?? 0)}</strong>
            <span className="shifo-kpi-helper">
              jami {formatUzs(summary?.totalBilledUzs ?? 0)}
            </span>
          </Card>
          <Card className={`shifo-kpi${(summary?.totalDebtUzs ?? 0) > 0 ? " shifo-kpi-debt" : ""}`}>
            <span className="shifo-kpi-label">Qarzlar</span>
            <strong>{formatUzs(summary?.totalDebtUzs ?? 0)}</strong>
            <span className="shifo-kpi-helper">tanlangan davr</span>
          </Card>
          <Card className="shifo-kpi">
            <span className="shifo-kpi-label">Qabullar</span>
            <strong>{summary?.counts.total ?? 0}</strong>
            <span className="shifo-kpi-helper">
              keldi {summary?.counts.completed ?? 0} · kelmadi {summary?.counts.noShow ?? 0}
            </span>
          </Card>
          <Card className="shifo-kpi">
            <span className="shifo-kpi-label">O&apos;rtacha chek</span>
            <strong>{formatUzs(summary?.averageCheckUzs ?? 0)}</strong>
            <span className="shifo-kpi-helper">yakunlanish {completionPct}%</span>
          </Card>
        </section>

        <Card>
          <div className="shifo-card-head">
            <h2>Kunlik tushum</h2>
          </div>
          <DailyBars summary={summary} />
        </Card>

        <Card>
          <div className="shifo-card-head">
            <h2>Top xizmatlar</h2>
          </div>
          {!summary || summary.topServices.length === 0 ? (
            <p className="shifo-muted">Bu davrda yakunlangan xizmat yo&apos;q.</p>
          ) : (
            <ul className="shifo-report-list">
              {summary.topServices.map((item) => (
                <li key={`${item.serviceId ?? "none"}-${item.serviceName}`}>
                  <strong>{item.serviceName}</strong>
                  <span>
                    {item.completedCount} ta · {formatUzs(item.paidUzs)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <div className="shifo-card-head">
            <h2>Qarzdorlar</h2>
          </div>
          {!summary || summary.debtors.length === 0 ? (
            <p className="shifo-muted">Hozircha ochiq qarz yo&apos;q.</p>
          ) : (
            <ul className="shifo-report-list">
              {summary.debtors.map((item) => (
                <li key={item.appointmentId} className="shifo-debtor-row">
                  <div>
                    <strong>{item.patientName}</strong>
                    <span className="shifo-muted">
                      {formatTashkentDateCompact(item.startAt)} · {item.serviceName ?? "Xizmat"}
                      {item.phoneE164 ? ` · ${formatUzPhoneDisplay(item.phoneE164)}` : ""}
                    </span>
                    <span>
                      Qarz {formatUzs(item.debtAmountUzs)} · to&apos;langan {formatUzs(item.paidAmountUzs)}
                    </span>
                  </div>
                  <Button
                    type="button"
                    className="shifo-button-sm"
                    loading={busyId === item.appointmentId}
                    onClick={() => void settle(item.appointmentId)}
                  >
                    To&apos;landi
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
          </>
        )}
      </div>
      </FeatureGate>
    </AppShell>
  );
}
