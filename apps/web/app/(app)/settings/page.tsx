"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  Switch,
  Table,
  Textarea,
} from "@shifoai/ui";
import type {
  ClinicSettings,
  Service,
  WorkingHoursDay,
} from "@shifoai/schemas";
import { AppShell } from "../../../components/app-shell";
import { useAuth } from "../../../lib/auth-context";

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

export default function SettingsPage() {
  const { api } = useAuth();
  const [settings, setSettings] = useState<ClinicSettings | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [days, setDays] = useState<WorkingHoursDay[]>(
    Array.from({ length: 7 }, (_, index) => emptyDay(index + 1)),
  );
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [serviceForm, setServiceForm] = useState({
    name: "",
    durationMinutes: 30,
    priceUzs: 100000,
  });

  async function reload(): Promise<void> {
    const [nextSettings, nextServices, hours] = await Promise.all([
      api.getClinicSettings(),
      api.listServices(),
      api.getWorkingHours(),
    ]);
    setSettings(nextSettings);
    setServices(nextServices);
    if (hours.days.length === 7) {
      setDays(hours.days);
    }
  }

  useEffect(() => {
    void reload().catch(() => setError("Sozlamalarni yuklab bo'lmadi."));
  }, [api]);

  async function saveSettings(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!settings) {
      return;
    }
    setError(null);
    try {
      const saved = await api.updateClinicSettings({
        name: settings.name,
        doctorName: settings.doctorName,
        phoneE164: settings.phoneE164,
        address: settings.address,
        slotBufferMinutes: settings.slotBufferMinutes,
      });
      setSettings(saved);
      setMessage("Kabinet ma'lumotlari saqlandi.");
    } catch {
      setError("Kabinet ma'lumotlarini saqlab bo'lmadi.");
    }
  }

  async function addService(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    try {
      await api.createService({
        name: serviceForm.name,
        durationMinutes: serviceForm.durationMinutes,
        priceUzs: serviceForm.priceUzs,
        isActive: true,
        sortOrder: services.length + 1,
      });
      setServiceForm({ name: "", durationMinutes: 30, priceUzs: 100000 });
      await reload();
      setMessage("Xizmat qo'shildi.");
    } catch {
      setError("Xizmatni qo'shib bo'lmadi.");
    }
  }

  async function saveHours(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    try {
      const saved = await api.updateWorkingHours({ days });
      setDays(saved.days);
      setMessage("Ish vaqti saqlandi.");
    } catch {
      setError("Ish vaqtini saqlab bo'lmadi.");
    }
  }

  return (
    <AppShell title="Sozlamalar">
      <div className="shifo-stack">
        {message ? <Alert tone="success">{message}</Alert> : null}
        {error ? <Alert tone="danger">{error}</Alert> : null}

        <Card>
          <h2>Kabinet ma'lumotlari</h2>
          {settings ? (
            <form className="shifo-stack" onSubmit={saveSettings}>
              <Field label="Kabinet nomi">
                <Input
                  value={settings.name}
                  onChange={(event) =>
                    setSettings({ ...settings, name: event.target.value })
                  }
                  required
                />
              </Field>
              <Field label="Shifokor ismi">
                <Input
                  value={settings.doctorName}
                  onChange={(event) =>
                    setSettings({ ...settings, doctorName: event.target.value })
                  }
                  required
                />
              </Field>
              <Field label="Telefon">
                <Input
                  value={settings.phoneE164 ?? ""}
                  onChange={(event) =>
                    setSettings({
                      ...settings,
                      phoneE164: event.target.value || null,
                    })
                  }
                  placeholder="+998901234567"
                />
              </Field>
              <Field label="Manzil">
                <Textarea
                  value={settings.address ?? ""}
                  onChange={(event) =>
                    setSettings({
                      ...settings,
                      address: event.target.value || null,
                    })
                  }
                />
              </Field>
              <Field label="Slot buferi (daqiqua)">
                <Input
                  type="number"
                  min={0}
                  max={120}
                  value={settings.slotBufferMinutes}
                  onChange={(event) =>
                    setSettings({
                      ...settings,
                      slotBufferMinutes: Number(event.target.value),
                    })
                  }
                />
              </Field>
              <p style={{ margin: 0, color: "var(--shifo-muted)" }}>
                Vaqt zonasi: {settings.timezone}
              </p>
              <Button type="submit">Saqlash</Button>
            </form>
          ) : (
            <p>Yuklanmoqda…</p>
          )}
        </Card>

        <Card>
          <h2>Xizmatlar va davomiylik</h2>
          <Table headers={["Nomi", "Davomiylik", "Narx", "Holat", ""]}>
            {services.map((service) => (
              <tr key={service.id}>
                <td>{service.name}</td>
                <td>{service.durationMinutes} daq</td>
                <td>{service.priceUzs.toLocaleString("uz-UZ")} so'm</td>
                <td>
                  <Badge tone={service.isActive ? "success" : "neutral"}>
                    {service.isActive ? "Faol" : "Nofaol"}
                  </Badge>
                </td>
                <td>
                  <div style={{ display: "flex", gap: 8 }}>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={async () => {
                        await api.updateService(service.id, {
                          isActive: !service.isActive,
                        });
                        await reload();
                      }}
                    >
                      {service.isActive ? "Nofaol qilish" : "Faollashtirish"}
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      onClick={async () => {
                        await api.deleteService(service.id);
                        await reload();
                      }}
                    >
                      O'chirish
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
          <form className="shifo-stack" style={{ marginTop: 16 }} onSubmit={addService}>
            <Field label="Yangi xizmat nomi">
              <Input
                value={serviceForm.name}
                onChange={(event) =>
                  setServiceForm({ ...serviceForm, name: event.target.value })
                }
                required
              />
            </Field>
            <div className="shifo-grid">
              <Field label="Davomiylik (daq)">
                <Input
                  type="number"
                  min={5}
                  value={serviceForm.durationMinutes}
                  onChange={(event) =>
                    setServiceForm({
                      ...serviceForm,
                      durationMinutes: Number(event.target.value),
                    })
                  }
                />
              </Field>
              <Field label="Narx (UZS)">
                <Input
                  type="number"
                  min={0}
                  value={serviceForm.priceUzs}
                  onChange={(event) =>
                    setServiceForm({
                      ...serviceForm,
                      priceUzs: Number(event.target.value),
                    })
                  }
                />
              </Field>
            </div>
            <Button type="submit">Xizmat qo'shish</Button>
          </form>
        </Card>

        <Card>
          <h2>Ish vaqti va tanaffuslar</h2>
          <form className="shifo-stack" onSubmit={saveHours}>
            {days.map((day, index) => (
              <div
                key={day.weekday}
                className="shifo-card"
                style={{ boxShadow: "none", padding: 14 }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 12,
                    alignItems: "center",
                  }}
                >
                  <strong>{WEEKDAYS[day.weekday - 1]}</strong>
                  <Switch
                    label={day.isOpen ? "Ochiq" : "Yopiq"}
                    checked={day.isOpen}
                    onChange={(isOpen) => {
                      const next = [...days];
                      next[index] = {
                        ...day,
                        isOpen,
                        startTime: isOpen ? day.startTime ?? "09:00" : null,
                        endTime: isOpen ? day.endTime ?? "18:00" : null,
                        breaks: isOpen
                          ? day.breaks.length
                            ? day.breaks
                            : day.weekday === 5
                              ? [{ start: "12:30", end: "14:30" }]
                              : [{ start: "13:00", end: "14:00" }]
                          : [],
                      };
                      setDays(next);
                    }}
                  />
                </div>
                {day.isOpen ? (
                  <div className="shifo-grid" style={{ marginTop: 12 }}>
                    <Field label="Boshlanish">
                      <Input
                        type="time"
                        value={day.startTime ?? "09:00"}
                        onChange={(event) => {
                          const next = [...days];
                          next[index] = { ...day, startTime: event.target.value };
                          setDays(next);
                        }}
                      />
                    </Field>
                    <Field label="Tugash">
                      <Input
                        type="time"
                        value={day.endTime ?? "18:00"}
                        onChange={(event) => {
                          const next = [...days];
                          next[index] = { ...day, endTime: event.target.value };
                          setDays(next);
                        }}
                      />
                    </Field>
                    <Field label="Tanaffus boshi">
                      <Input
                        type="time"
                        value={day.breaks[0]?.start ?? ""}
                        onChange={(event) => {
                          const next = [...days];
                          const end = day.breaks[0]?.end ?? "14:00";
                          next[index] = {
                            ...day,
                            breaks: event.target.value
                              ? [{ start: event.target.value, end }]
                              : [],
                          };
                          setDays(next);
                        }}
                      />
                    </Field>
                    <Field label="Tanaffus oxiri">
                      <Input
                        type="time"
                        value={day.breaks[0]?.end ?? ""}
                        onChange={(event) => {
                          const next = [...days];
                          const start = day.breaks[0]?.start ?? "13:00";
                          next[index] = {
                            ...day,
                            breaks: event.target.value
                              ? [{ start, end: event.target.value }]
                              : [],
                          };
                          setDays(next);
                        }}
                      />
                    </Field>
                  </div>
                ) : null}
              </div>
            ))}
            <Button type="submit">Ish vaqtini saqlash</Button>
          </form>
        </Card>
      </div>
    </AppShell>
  );
}
