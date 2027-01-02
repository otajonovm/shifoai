"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { CalendarDays, MessageCircle, Plus, Search } from "lucide-react";
import type { Appointment, TodayDashboardResponse } from "@shifoai/schemas";
import { UI_STATUS_LABEL } from "@shifoai/schemas";
import { Badge, Button, Card, Input } from "@shifoai/ui";
import { AppShell } from "../../components/app-shell";
import { TodaySkeleton } from "../../components/skeletons";
import { AppointmentCheckout } from "../../components/appointment-checkout";
import { AppointmentForm } from "../../components/appointment-form";
import { useToast } from "../../components/use-toast";
import { formatTashkentTime } from "../../lib/appointment-time";
import { formatTashkentDateShort } from "../../lib/date-uz";
import { formatUzs } from "../../lib/format";
import { greetingName } from "../../lib/patient-greeting";
import { useAuth } from "../../lib/auth-context";

export default function TodayPage() {
  const { user, api, loading: authLoading, accessToken } = useAuth();
  const router = useRouter();
  const { show, toast } = useToast();
  const name = user ? greetingName(user.fullName) : "";
  const [homeQuery, setHomeQuery] = useState("");
  const [dashboard, setDashboard] = useState<TodayDashboardResponse | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [checkout, setCheckout] = useState<Appointment | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);

  useEffect(() => {
    setHighlightId(new URLSearchParams(window.location.search).get("id"));
  }, []);

  const reload = useCallback(async (): Promise<void> => {
    setDashboard(await api.getTodayDashboard());
  }, [api]);

  useEffect(() => {
    if (authLoading || !accessToken) return;
    let cancelled = false;
    void (async () => {
      try {
        const data = await api.getTodayDashboard();
        if (!cancelled) setDashboard(data);
      } catch {
        if (!cancelled) show("danger", "Bugungi ma'lumotni yuklab bo'lmadi.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, accessToken, api, show]);

  function onSearchSubmit(event: FormEvent): void {
    event.preventDefault();
    const q = homeQuery.trim();
    router.push(q ? `/patients?q=${encodeURIComponent(q)}` : "/patients");
  }

  async function setStatus(
    appointment: Appointment,
    status: "keldi" | "kelmadi" | "tasdiqlangan" | "bekor",
  ): Promise<void> {
    try {
      await api.updateAppointmentStatus(appointment.id, { status });
      await reload();
      show("success", "Holat yangilandi.");
    } catch {
      show("danger", "Holatni yangilab bo'lmadi.");
    }
  }

  const kpis = [
    {
      label: "Bugungi qabullar",
      value: dashboard?.kpis.totalToday ?? 0,
      helper: `${dashboard?.kpis.freeSlots ?? 0} ta bo'sh vaqt`,
      desktopOnly: false,
    },
    {
      label: "Keldi",
      value: dashboard?.kpis.completed ?? 0,
      helper: "bugun",
      desktopOnly: false,
    },
    {
      label: "Kutilmoqda",
      value: dashboard?.kpis.waiting ?? 0,
      helper: "tasdiqlangan / yangi",
      desktopOnly: false,
    },
    {
      label: "Kelmadi",
      value: dashboard?.kpis.noShow ?? 0,
      helper: "bugun",
      desktopOnly: false,
    },
    {
      label: "Bekor",
      value: dashboard?.kpis.cancelled ?? 0,
      helper: "bugun",
      desktopOnly: true,
    },
  ] as const;

  return (
    <AppShell title="Bugun">
      {toast}
      <div className="shifo-stack">
        <div className="shifo-mobile-only">
          <form className="shifo-search" onSubmit={onSearchSubmit}>
            <Search size={24} strokeWidth={1.75} aria-hidden="true" />
            <Input
              type="search"
              name="patient-search"
              value={homeQuery}
              onChange={(event) => setHomeQuery(event.target.value)}
              placeholder="Bemor qidirish: ism yoki telefon"
              aria-label="Bemor qidirish"
            />
          </form>
        </div>

        <div className="shifo-page-head shifo-today-head">
          <div>
            <h2>{name ? `Xayrli kun, ${name}` : "Xayrli kun"}</h2>
            <p>{formatTashkentDateShort()} · Toshkent (UTC+5)</p>
          </div>
          <Button type="button" onClick={() => setFormOpen(true)}>
            <Plus size={18} aria-hidden="true" />
            Yangi qabul
          </Button>
        </div>
      </div>

      {!dashboard ? (
        <TodaySkeleton />
      ) : (
        <>
      <section className="shifo-kpis" aria-label="Tezkor ko'rsatkichlar">
        {kpis.map((kpi) => (
          <Card
            key={kpi.label}
            className={`shifo-kpi${kpi.desktopOnly ? " shifo-kpi-desktop-only" : ""}`}
          >
            <span className="shifo-kpi-label">{kpi.label}</span>
            <strong>{kpi.value}</strong>
            <span className="shifo-kpi-helper">{kpi.helper}</span>
          </Card>
        ))}
      </section>

      <div className="shifo-home-grid">
        <Card aria-labelledby="today-appointments">
          <div className="shifo-card-head">
            <h2 id="today-appointments">Bugungi qabullar</h2>
            <Link href="/calendar" className="shifo-button shifo-button-secondary">
              Kalendar
            </Link>
          </div>

          {dashboard.appointments.length === 0 ? (
            <div className="shifo-empty-state">
              <span className="shifo-empty-state-icon" aria-hidden="true">
                <CalendarDays size={24} strokeWidth={1.75} />
              </span>
              <p>Hozircha bugungi qabul yo&apos;q. Yangi yozuv qo&apos;shing.</p>
              <Button type="button" onClick={() => setFormOpen(true)}>
                + Yangi qabul
              </Button>
            </div>
          ) : (
            <ul className="shifo-appt-list">
              {dashboard.appointments.map((appt) => (
                <li
                  key={appt.id}
                  className="shifo-appt-row"
                  aria-current={highlightId === appt.id ? "true" : undefined}
                >
                  <div className="shifo-appt-time">
                    <strong>{formatTashkentTime(appt.startAt)}</strong>
                    <span>
                      {appt.serviceDurationMinutes
                        ? `${appt.serviceDurationMinutes} daq`
                        : "—"}
                    </span>
                  </div>
                  <div className="shifo-appt-main">
                    <Link href={`/patients/${appt.patientId}`} className="shifo-appt-name">
                      {appt.patientName ?? "Bemor"}
                    </Link>
                    <span className="shifo-muted">{appt.serviceName ?? "Xizmat"}</span>
                    {appt.paidAmountUzs || appt.debtAmountUzs || appt.clinicalNote ? (
                      <span className="shifo-visit-money">
                        {appt.paidAmountUzs ? `To'langan ${formatUzs(appt.paidAmountUzs)}` : null}
                        {appt.debtAmountUzs ? ` · Qarz ${formatUzs(appt.debtAmountUzs)}` : null}
                        {appt.clinicalNote ? ` · ${appt.clinicalNote}` : null}
                      </span>
                    ) : null}
                  </div>
                  <Badge tone={appt.status}>{UI_STATUS_LABEL[appt.status]}</Badge>
                  <div className="shifo-appt-actions">
                    {appt.status !== "keldi" && appt.status !== "bekor" ? (
                      <Button
                        type="button"
                        variant="secondary"
                        className="shifo-button-sm"
                        onClick={() => setCheckout(appt)}
                      >
                        Keldi
                      </Button>
                    ) : null}
                    {appt.status === "keldi" ? (
                      <Button
                        type="button"
                        variant="secondary"
                        className="shifo-button-sm"
                        onClick={() => setCheckout(appt)}
                      >
                        To&apos;lov
                      </Button>
                    ) : null}
                    {appt.status !== "kelmadi" && appt.status !== "bekor" ? (
                      <Button
                        type="button"
                        variant="secondary"
                        className="shifo-button-sm"
                        onClick={() => void setStatus(appt, "kelmadi")}
                      >
                        Kelmadi
                      </Button>
                    ) : null}
                    <Link
                      href="/chats"
                      className="shifo-button shifo-button-secondary shifo-button-sm"
                    >
                      Chat
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="shifo-home-side">
          <Card aria-labelledby="waiting-for-you">
            <div className="shifo-card-head">
              <h2 id="waiting-for-you">Sizni kutmoqda</h2>
              <Link href="/chats" className="shifo-button shifo-button-secondary shifo-button-sm">
                Chatlar
              </Link>
            </div>
            {(dashboard.handedOffConversations?.length ?? 0) === 0 ? (
              <div className="shifo-empty-state">
                <span className="shifo-empty-state-icon" aria-hidden="true">
                  <MessageCircle size={24} strokeWidth={1.75} />
                </span>
                <p>Hozircha sizga uzatilgan chat yo&apos;q.</p>
              </div>
            ) : (
              <ul className="shifo-handoff-list">
                {dashboard.handedOffConversations.map((chat) => (
                  <li key={chat.id}>
                    <Link href={`/chats?c=${encodeURIComponent(chat.id)}`} className="shifo-handoff-row">
                      <div className="shifo-handoff-row-top">
                        <strong>{chat.patientName ?? "Noma'lum"}</strong>
                        {chat.emergencyFlagged ? (
                          <span className="shifo-badge shifo-badge-danger">103</span>
                        ) : null}
                      </div>
                      <p>{chat.preview ?? chat.handoffReason ?? "Javob kutmoqda"}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <Link
              href="/chats"
              className="shifo-button shifo-button-primary shifo-button-block"
            >
              Chatlarni ochish
            </Link>
          </Card>

          <Card className="shifo-warning-card" aria-labelledby="reminder-warning">
            <h3 id="reminder-warning">Eslatma yetmaydi</h3>
            <p>
              Eslatma olishni bosmagan bemorlar bo&apos;lsa, ertangi qabul haqida ularga
              o&apos;zingiz yozing.
            </p>
          </Card>
        </div>
      </div>
        </>
      )}

      <AppointmentForm
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSaved={async () => {
          show("success", "Qabul saqlandi.");
          await reload();
        }}
      />
      <AppointmentCheckout
        appointment={checkout}
        open={Boolean(checkout)}
        onClose={() => setCheckout(null)}
        onSave={async (input) => {
          if (!checkout) return;
          try {
            await api.checkoutAppointment(checkout.id, { ...input, complete: true });
            await reload();
            show("success", "Qabul yakunlandi.");
          } catch {
            show("danger", "To'lovni saqlab bo'lmadi.");
            throw new Error("checkout failed");
          }
        }}
      />
    </AppShell>
  );
}
