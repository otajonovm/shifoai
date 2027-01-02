"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { Appointment } from "@shifoai/schemas";
import { UI_STATUS_LABEL } from "@shifoai/schemas";
import { Badge, Button } from "@shifoai/ui";
import { AppShell } from "../../../components/app-shell";
import { CalendarSkeleton } from "../../../components/skeletons";
import { AppointmentCheckout } from "../../../components/appointment-checkout";
import { AppointmentForm } from "../../../components/appointment-form";
import { useToast } from "../../../components/use-toast";
import {
  addDaysYmd,
  formatTashkentDayLabel,
  formatTashkentTime,
  formatWeekRangeLabel,
  startOfWeekYmd,
  tashkentHourMinute,
  tashkentYmd,
  weekDays,
} from "../../../lib/appointment-time";
import { useAuth } from "../../../lib/auth-context";

const HOURS = [9, 10, 11, 12, 13, 14, 15, 16, 17];
const LEGEND = [
  "tasdiqlangan",
  "yangi",
  "kutilmoqda",
  "kelmadi",
  "bekor",
] as const;

export default function CalendarPage() {
  const { api, loading: authLoading, accessToken } = useAuth();
  const { show, toast } = useToast();
  const [mode, setMode] = useState<"kun" | "hafta">("hafta");
  const [anchor, setAnchor] = useState(tashkentYmd());
  const [items, setItems] = useState<Appointment[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Appointment | null>(null);
  const [selected, setSelected] = useState<Appointment | null>(null);
  const [checkout, setCheckout] = useState<Appointment | null>(null);
  const [loaded, setLoaded] = useState(false);

  const weekStart = startOfWeekYmd(anchor);
  const days = useMemo(
    () => (mode === "hafta" ? weekDays(weekStart) : [anchor]),
    [mode, weekStart, anchor],
  );
  const rangeFrom = `${days[0]}T00:00:00+05:00`;
  const rangeTo = `${addDaysYmd(days[days.length - 1]!, 1)}T00:00:00+05:00`;

  const reload = useCallback(async (): Promise<void> => {
    const result = await api.listAppointments({ from: rangeFrom, to: rangeTo });
    setItems(result.items);
  }, [api, rangeFrom, rangeTo]);

  useEffect(() => {
    if (authLoading || !accessToken) return;
    let cancelled = false;
    void (async () => {
      try {
        await reload();
      } catch {
        if (!cancelled) show("danger", "Kalendarni yuklab bo'lmadi.");
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, accessToken, reload, show]);

  function apptsForDay(ymd: string): Appointment[] {
    return items.filter((item) => tashkentYmd(new Date(item.startAt)) === ymd);
  }

  async function setStatus(
    appointment: Appointment,
    status: "keldi" | "kelmadi" | "tasdiqlangan" | "bekor",
  ): Promise<void> {
    try {
      await api.updateAppointmentStatus(appointment.id, { status });
      setSelected(null);
      await reload();
      show("success", "Holat yangilandi.");
    } catch {
      show("danger", "Holatni yangilab bo'lmadi.");
    }
  }

  return (
    <AppShell title="Kalendar">
      {toast}
      <div className="shifo-calendar-page">
        <div className="shifo-calendar-toolbar">
          <div className="shifo-seg" role="tablist" aria-label="Ko'rinish">
            <button
              type="button"
              className={mode === "kun" ? "active" : ""}
              onClick={() => setMode("kun")}
            >
              Kun
            </button>
            <button
              type="button"
              className={mode === "hafta" ? "active" : ""}
              onClick={() => setMode("hafta")}
            >
              Hafta
            </button>
          </div>

          <div className="shifo-calendar-nav">
            <button
              type="button"
              className="shifo-icon-button"
              aria-label="Oldingi"
              onClick={() =>
                setAnchor(addDaysYmd(anchor, mode === "hafta" ? -7 : -1))
              }
            >
              <ChevronLeft size={20} />
            </button>
            <strong>
              {mode === "hafta"
                ? formatWeekRangeLabel(days[0]!, days[6]!)
                : formatTashkentDayLabel(anchor)}
            </strong>
            <button
              type="button"
              className="shifo-icon-button"
              aria-label="Keyingi"
              onClick={() =>
                setAnchor(addDaysYmd(anchor, mode === "hafta" ? 7 : 1))
              }
            >
              <ChevronRight size={20} />
            </button>
            <Button
              type="button"
              variant="secondary"
              className="shifo-button-sm"
              onClick={() => setAnchor(tashkentYmd())}
            >
              Bugun
            </Button>
          </div>

          <div className="shifo-calendar-legend shifo-desktop-only">
            {LEGEND.map((status) => (
              <span key={status} className={`shifo-legend shifo-legend-${status}`}>
                {UI_STATUS_LABEL[status]}
              </span>
            ))}
          </div>

          <Button
            type="button"
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <Plus size={18} aria-hidden="true" />
            Qabul
          </Button>
        </div>

        {!loaded ? (
          <CalendarSkeleton />
        ) : mode === "hafta" ? (
          <div className="shifo-week-grid" style={{ ["--days" as string]: days.length }}>
            <div className="shifo-week-hours" aria-hidden="true">
              <div className="shifo-week-corner" />
              {HOURS.map((hour) => (
                <div key={hour} className="shifo-week-hour">
                  {String(hour).padStart(2, "0")}:00
                </div>
              ))}
            </div>
            {days.map((ymd) => (
              <div
                key={ymd}
                className={`shifo-week-col${ymd === tashkentYmd() ? " shifo-week-col-today" : ""}`}
              >
                <div className="shifo-week-col-head">{formatTashkentDayLabel(ymd)}</div>
                <div className="shifo-week-col-body">
                  {HOURS.map((hour) => (
                    <div
                      key={hour}
                      className={`shifo-week-cell${hour === 13 ? " shifo-week-break" : ""}`}
                    >
                      {hour === 13 ? <span className="shifo-break-label">Tanaffus</span> : null}
                    </div>
                  ))}
                  {apptsForDay(ymd).map((appt) => {
                    const { hour, minute } = tashkentHourMinute(appt.startAt);
                    const top = ((hour - 9) * 60 + minute) * (64 / 60);
                    const duration = appt.serviceDurationMinutes ?? 30;
                    const height = Math.max(28, duration * (64 / 60));
                    return (
                      <button
                        key={appt.id}
                        type="button"
                        className={`shifo-week-event shifo-week-event-${appt.status}`}
                        style={{ top, height }}
                        onClick={() => setSelected(appt)}
                      >
                        <span>
                          {formatTashkentTime(appt.startAt)} {appt.patientName?.split(" ")[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <ul className="shifo-day-list">
            {apptsForDay(anchor).length === 0 ? (
              <li className="shifo-empty">Bu kunda qabul yo&apos;q.</li>
            ) : (
              apptsForDay(anchor).map((appt) => (
                <li key={appt.id}>
                  <button
                    type="button"
                    className="shifo-day-item"
                    onClick={() => setSelected(appt)}
                  >
                    <strong>{formatTashkentTime(appt.startAt)}</strong>
                    <span>{appt.patientName}</span>
                    <span className="shifo-muted">{appt.serviceName}</span>
                    <Badge tone={appt.status}>{UI_STATUS_LABEL[appt.status]}</Badge>
                  </button>
                </li>
              ))
            )}
          </ul>
        )}

        {selected ? (
          <div className="shifo-drawer" role="dialog" aria-label="Qabul">
            <div className="shifo-drawer-card">
              <div className="shifo-card-head">
                <h3>{selected.patientName}</h3>
                <button
                  type="button"
                  className="shifo-icon-button"
                  aria-label="Yopish"
                  onClick={() => setSelected(null)}
                >
                  ×
                </button>
              </div>
              <p>
                {formatTashkentTime(selected.startAt)} · {selected.serviceName}
              </p>
              <Badge tone={selected.status}>{UI_STATUS_LABEL[selected.status]}</Badge>
              <div className="shifo-form-actions" style={{ justifyContent: "stretch" }}>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setEditing(selected);
                    setFormOpen(true);
                  }}
                >
                  Qayta rejalashtirish
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    setCheckout(selected);
                    setSelected(null);
                  }}
                >
                  Keldi
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void setStatus(selected, "kelmadi")}
                >
                  Kelmadi
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  onClick={() => void setStatus(selected, "bekor")}
                >
                  Bekor qilish
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <AppointmentForm
        open={formOpen}
        editing={editing}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSaved={async () => {
          show("success", editing ? "Qabul yangilandi." : "Qabul qo‘shildi.");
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
