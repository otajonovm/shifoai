"use client";

import { FormEvent, useEffect, useState } from "react";
import { Alert, Button, Field, Switch } from "@shifoai/ui";
import type { WorkingHoursDay } from "@shifoai/schemas";
import { workingHoursUpdateSchema } from "@shifoai/schemas";
import { ApiError } from "@shifoai/api-client";
import { AppShell } from "../../../../components/app-shell";
import { HoursSkeleton } from "../../../../components/skeletons";
import { SettingsBack } from "../../../../components/settings-back";
import { TimeSelect } from "../../../../components/time-select";
import { useToast } from "../../../../components/use-toast";
import { useAuth } from "../../../../lib/auth-context";
import { ensureTimeOption } from "../../../../lib/time-options";

const WEEKDAYS = [
  "Dushanba",
  "Seshanba",
  "Chorshanba",
  "Payshanba",
  "Juma",
  "Shanba",
  "Yakshanba",
];

const emptyDay = (weekday: number): WorkingHoursDay => ({
  weekday,
  isOpen: weekday < 7,
  startTime: weekday < 7 ? "09:00" : null,
  endTime: weekday < 7 ? "18:00" : null,
  breaks:
    weekday === 5
      ? [{ start: "12:30", end: "14:30" }]
      : weekday < 7
        ? [{ start: "13:00", end: "14:00" }]
        : [],
});

export default function WorkingHoursPage() {
  const { api, loading: authLoading, accessToken } = useAuth();
  const { show, toast } = useToast();
  const [days, setDays] = useState<WorkingHoursDay[]>(
    Array.from({ length: 7 }, (_, index) => emptyDay(index + 1)),
  );
  const [hoursError, setHoursError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (authLoading || !accessToken) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const hours = await api.getWorkingHours();
        if (!cancelled && hours.days.length === 7) {
          setDays(hours.days);
        }
      } catch {
        if (!cancelled) {
          show("danger", "Ish vaqtini yuklab bo'lmadi.");
        }
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, accessToken, api, show]);

  function updateDay(index: number, patch: Partial<WorkingHoursDay>): void {
    setDays((current) => {
      const next = [...current];
      const day = next[index];
      if (day) {
        next[index] = { ...day, ...patch };
      }
      return next;
    });
    setHoursError(null);
  }

  async function saveHours(event: FormEvent): Promise<void> {
    event.preventDefault();
    setHoursError(null);
    const parsed = workingHoursUpdateSchema.safeParse({ days });
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "Ish vaqti noto'g'ri kiritilgan.";
      setHoursError(message);
      show("danger", message);
      return;
    }
    setBusy(true);
    try {
      const saved = await api.updateWorkingHours(parsed.data);
      setDays(saved.days);
      show("success", "Ish vaqti saqlandi.");
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Ish vaqtini saqlab bo'lmadi.";
      setHoursError(message);
      show("danger", message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell title="Ish vaqti va tanaffuslar">
      <div className="shifo-stack shifo-settings-page">
        <SettingsBack />
        {toast}
        {hoursError ? <Alert tone="danger">{hoursError}</Alert> : null}
        {!loaded ? (
          <HoursSkeleton />
        ) : (
        <form className="shifo-stack" onSubmit={saveHours} noValidate>
          {days.map((day, index) => {
            const weekdayName = WEEKDAYS[day.weekday - 1] ?? "";
            return (
              <div key={day.weekday} className="shifo-hours-day">
                <div className="shifo-hours-day-head">
                  <strong>{weekdayName}</strong>
                  <Switch
                    label={day.isOpen ? "Ochiq" : "Yopiq"}
                    checked={day.isOpen}
                    onChange={(isOpen) =>
                      updateDay(index, {
                        isOpen,
                        startTime: isOpen ? (day.startTime ?? "09:00") : null,
                        endTime: isOpen ? (day.endTime ?? "18:00") : null,
                        breaks: isOpen
                          ? day.breaks.length
                            ? day.breaks
                            : day.weekday === 5
                              ? [{ start: "12:30", end: "14:30" }]
                              : [{ start: "13:00", end: "14:00" }]
                          : [],
                      })
                    }
                  />
                </div>
                {day.isOpen ? (
                  <div className="shifo-hours-pairs">
                    <div className="shifo-time-pair" role="group" aria-label="Ish vaqti">
                      <span className="shifo-time-pair-label">Ish vaqti</span>
                      <div className="shifo-time-pair-fields">
                        <Field label="Boshlanish">
                          <TimeSelect
                            ariaLabel={`${weekdayName} boshlanish`}
                            value={ensureTimeOption(day.startTime, "09:00")}
                            onChange={(startTime) => updateDay(index, { startTime })}
                          />
                        </Field>
                        <Field label="Tugash">
                          <TimeSelect
                            ariaLabel={`${weekdayName} tugash`}
                            value={ensureTimeOption(day.endTime, "18:00")}
                            onChange={(endTime) => updateDay(index, { endTime })}
                          />
                        </Field>
                      </div>
                    </div>
                    <div className="shifo-time-pair" role="group" aria-label="Tanaffus">
                      <span className="shifo-time-pair-label">Tanaffus</span>
                      <div className="shifo-time-pair-fields">
                        <Field label="Boshi">
                          <TimeSelect
                            ariaLabel={`${weekdayName} tanaffus boshi`}
                            value={ensureTimeOption(day.breaks[0]?.start, "13:00")}
                            onChange={(start) =>
                              updateDay(index, {
                                breaks: [{ start, end: day.breaks[0]?.end ?? "14:00" }],
                              })
                            }
                          />
                        </Field>
                        <Field label="Oxiri">
                          <TimeSelect
                            ariaLabel={`${weekdayName} tanaffus oxiri`}
                            value={ensureTimeOption(day.breaks[0]?.end, "14:00")}
                            onChange={(end) =>
                              updateDay(index, {
                                breaks: [{ start: day.breaks[0]?.start ?? "13:00", end }],
                              })
                            }
                          />
                        </Field>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
          <Button type="submit" className="shifo-button-block" loading={busy}>
            Ish vaqtini saqlash
          </Button>
        </form>
        )}
      </div>
    </AppShell>
  );
}
