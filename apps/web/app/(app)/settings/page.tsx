"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  Modal,
  Switch,
  Table,
  Textarea,
} from "@shifoai/ui";
import type {
  ClinicSettings,
  Service,
  WorkingHoursDay,
} from "@shifoai/schemas";
import { workingHoursUpdateSchema } from "@shifoai/schemas";
import { ApiError } from "@shifoai/api-client";
import { AppShell } from "../../../components/app-shell";
import { useAuth } from "../../../lib/auth-context";
import { ensureTimeOption, TIME_OPTIONS_15 } from "../../../lib/time-options";

const WEEKDAYS = [
  "Dushanba",
  "Seshanba",
  "Chorshanba",
  "Payshanba",
  "Juma",
  "Shanba",
  "Yakshanba",
];

type SettingsTab = "cabinet" | "services" | "hours";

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

function TimeSelect({
  value,
  onChange,
  ariaLabel,
}: {
  value: string;
  onChange: (next: string) => void;
  ariaLabel: string;
}) {
  const options =
    TIME_OPTIONS_15.includes(value) || !value
      ? TIME_OPTIONS_15
      : [value, ...TIME_OPTIONS_15];
  return (
    <select
      className="shifo-select"
      aria-label={ariaLabel}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );
}

export default function SettingsPage() {
  const { api, loading: authLoading, accessToken } = useAuth();
  const [tab, setTab] = useState<SettingsTab>("cabinet");
  const [settings, setSettings] = useState<ClinicSettings | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [days, setDays] = useState<WorkingHoursDay[]>(
    Array.from({ length: 7 }, (_, index) => emptyDay(index + 1)),
  );
  const [toast, setToast] = useState<{ tone: "success" | "danger"; text: string } | null>(
    null,
  );
  const [cabinetErrors, setCabinetErrors] = useState<Record<string, string>>({});
  const [serviceErrors, setServiceErrors] = useState<Record<string, string>>({});
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [hoursError, setHoursError] = useState<string | null>(null);
  const [serviceForm, setServiceForm] = useState({
    name: "",
    durationMinutes: 30,
    priceUzs: 100000,
  });
  const [editing, setEditing] = useState<Service | null>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    durationMinutes: 30,
    priceUzs: 0,
  });
  const [deleting, setDeleting] = useState<Service | null>(null);
  const [busy, setBusy] = useState(false);

  function showToast(tone: "success" | "danger", text: string): void {
    setToast({ tone, text });
  }

  useEffect(() => {
    if (!toast) {
      return;
    }
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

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
    if (authLoading || !accessToken) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const [nextSettings, nextServices, hours] = await Promise.all([
          api.getClinicSettings(),
          api.listServices(),
          api.getWorkingHours(),
        ]);
        if (cancelled) {
          return;
        }
        setSettings(nextSettings);
        setServices(nextServices);
        if (hours.days.length === 7) {
          setDays(hours.days);
        }
      } catch {
        if (!cancelled) {
          setToast({ tone: "danger", text: "Sozlamalarni yuklab bo'lmadi." });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, accessToken, api]);

  async function saveSettings(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!settings) {
      return;
    }
    const errors: Record<string, string> = {};
    if (!settings.name.trim()) {
      errors.name = "Kabinet nomini kiriting.";
    }
    if (!settings.doctorName.trim()) {
      errors.doctorName = "Shifokor ismini kiriting.";
    }
    if (
      settings.phoneE164 &&
      !/^\+998\d{9}$/.test(settings.phoneE164)
    ) {
      errors.phoneE164 = "Telefon +998XXXXXXXXX formatida bo'lishi kerak.";
    }
    setCabinetErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }
    setBusy(true);
    try {
      const saved = await api.updateClinicSettings({
        name: settings.name.trim(),
        doctorName: settings.doctorName.trim(),
        phoneE164: settings.phoneE164,
        address: settings.address,
        slotBufferMinutes: settings.slotBufferMinutes,
      });
      setSettings(saved);
      showToast("success", "Kabinet ma'lumotlari saqlandi.");
    } catch (err) {
      showToast(
        "danger",
        err instanceof ApiError ? err.message : "Kabinet ma'lumotlarini saqlab bo'lmadi.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function addService(event: FormEvent): Promise<void> {
    event.preventDefault();
    const errors: Record<string, string> = {};
    if (!serviceForm.name.trim()) {
      errors.name = "Xizmat nomini kiriting.";
    }
    if (serviceForm.durationMinutes < 5) {
      errors.durationMinutes = "Davomiylik kamida 5 daqiqa bo'lishi kerak.";
    }
    if (serviceForm.priceUzs < 0) {
      errors.priceUzs = "Narx manfiy bo'lishi mumkin emas.";
    }
    setServiceErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }
    setBusy(true);
    try {
      await api.createService({
        name: serviceForm.name.trim(),
        durationMinutes: serviceForm.durationMinutes,
        priceUzs: serviceForm.priceUzs,
        isActive: true,
        sortOrder: services.length + 1,
      });
      setServiceForm({ name: "", durationMinutes: 30, priceUzs: 100000 });
      await reload();
      showToast("success", "Xizmat qo'shildi.");
    } catch (err) {
      showToast(
        "danger",
        err instanceof ApiError ? err.message : "Xizmatni qo'shib bo'lmadi.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function toggleService(service: Service): Promise<void> {
    try {
      await api.updateService(service.id, { isActive: !service.isActive });
      await reload();
      showToast(
        "success",
        service.isActive ? "Xizmat nofaol qilindi." : "Xizmat faollashtirildi.",
      );
    } catch {
      showToast("danger", "Xizmat holatini o'zgartirib bo'lmadi.");
    }
  }

  function openEdit(service: Service): void {
    setEditing(service);
    setEditForm({
      name: service.name,
      durationMinutes: service.durationMinutes,
      priceUzs: service.priceUzs,
    });
    setEditErrors({});
  }

  async function saveEdit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!editing) {
      return;
    }
    const errors: Record<string, string> = {};
    if (!editForm.name.trim()) {
      errors.name = "Xizmat nomini kiriting.";
    }
    if (editForm.durationMinutes < 5) {
      errors.durationMinutes = "Davomiylik kamida 5 daqiqa bo'lishi kerak.";
    }
    if (editForm.priceUzs < 0) {
      errors.priceUzs = "Narx manfiy bo'lishi mumkin emas.";
    }
    setEditErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }
    setBusy(true);
    try {
      await api.updateService(editing.id, {
        name: editForm.name.trim(),
        durationMinutes: editForm.durationMinutes,
        priceUzs: editForm.priceUzs,
      });
      setEditing(null);
      await reload();
      showToast("success", "Xizmat yangilandi.");
    } catch (err) {
      showToast(
        "danger",
        err instanceof ApiError ? err.message : "Xizmatni yangilab bo'lmadi.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete(): Promise<void> {
    if (!deleting) {
      return;
    }
    setBusy(true);
    try {
      await api.deleteService(deleting.id);
      setDeleting(null);
      await reload();
      showToast("success", "Xizmat o'chirildi.");
    } catch {
      showToast("danger", "Xizmatni o'chirib bo'lmadi.");
    } finally {
      setBusy(false);
    }
  }

  async function saveHours(event: FormEvent): Promise<void> {
    event.preventDefault();
    setHoursError(null);
    const parsed = workingHoursUpdateSchema.safeParse({ days });
    if (!parsed.success) {
      const message =
        parsed.error.issues[0]?.message ?? "Ish vaqti noto'g'ri kiritilgan.";
      setHoursError(message);
      showToast("danger", message);
      return;
    }
    setBusy(true);
    try {
      const saved = await api.updateWorkingHours(parsed.data);
      setDays(saved.days);
      showToast("success", "Ish vaqti saqlandi.");
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : "Ish vaqtini saqlab bo'lmadi.";
      setHoursError(message);
      showToast("danger", message);
    } finally {
      setBusy(false);
    }
  }

  function renderServiceActions(service: Service) {
    return (
      <div className="shifo-service-actions">
        <Switch
          label={service.isActive ? "Faol" : "Nofaol"}
          checked={service.isActive}
          onChange={() => {
            void toggleService(service);
          }}
        />
        <Button type="button" variant="secondary" onClick={() => openEdit(service)}>
          Tahrirlash
        </Button>
        <Button type="button" variant="danger" onClick={() => setDeleting(service)}>
          O'chirish
        </Button>
      </div>
    );
  }

  return (
    <AppShell title="Sozlamalar">
      <div className="shifo-stack shifo-settings">
        {toast ? (
          <Alert tone={toast.tone} onClose={() => setToast(null)}>
            {toast.text}
          </Alert>
        ) : null}

        <div className="shifo-tabs" role="tablist" aria-label="Sozlamalar bo'limlari">
          {(
            [
              ["cabinet", "Kabinet"],
              ["services", "Xizmatlar"],
              ["hours", "Ish vaqti"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              className={`shifo-tab${tab === id ? " shifo-tab-active" : ""}`}
              aria-selected={tab === id}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "cabinet" ? (
          <Card>
            <h2>Kabinet ma'lumotlari</h2>
            {settings ? (
              <form className="shifo-stack" onSubmit={saveSettings} noValidate>
                <Field label="Kabinet nomi" error={cabinetErrors.name}>
                  <Input
                    value={settings.name}
                    error={Boolean(cabinetErrors.name)}
                    onChange={(event) =>
                      setSettings({ ...settings, name: event.target.value })
                    }
                  />
                </Field>
                <Field label="Shifokor ismi" error={cabinetErrors.doctorName}>
                  <Input
                    value={settings.doctorName}
                    error={Boolean(cabinetErrors.doctorName)}
                    onChange={(event) =>
                      setSettings({ ...settings, doctorName: event.target.value })
                    }
                  />
                </Field>
                <Field label="Telefon" error={cabinetErrors.phoneE164}>
                  <Input
                    value={settings.phoneE164 ?? ""}
                    error={Boolean(cabinetErrors.phoneE164)}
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
                <Button type="submit" disabled={busy}>
                  Saqlash
                </Button>
              </form>
            ) : (
              <p>Yuklanmoqda…</p>
            )}
          </Card>
        ) : null}

        {tab === "services" ? (
          <Card>
            <h2>Xizmatlar va davomiylik</h2>
            <div className="shifo-service-table">
              <Table headers={["Nomi", "Davomiylik", "Narx", "Holat", "Amallar"]}>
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
                    <td>{renderServiceActions(service)}</td>
                  </tr>
                ))}
              </Table>
            </div>
            <div className="shifo-service-cards" aria-label="Xizmatlar kartalari">
              {services.length === 0 ? (
                <p className="shifo-empty" style={{ margin: 0 }}>
                  Hozircha xizmat yo'q.
                </p>
              ) : (
                services.map((service) => (
                  <article key={service.id} className="shifo-service-card">
                    <div className="shifo-service-card-head">
                      <strong>{service.name}</strong>
                      <Badge tone={service.isActive ? "success" : "neutral"}>
                        {service.isActive ? "Faol" : "Nofaol"}
                      </Badge>
                    </div>
                    <p>
                      {service.durationMinutes} daq ·{" "}
                      {service.priceUzs.toLocaleString("uz-UZ")} so'm
                    </p>
                    {renderServiceActions(service)}
                  </article>
                ))
              )}
            </div>
            <form
              className="shifo-stack"
              style={{ marginTop: 16 }}
              onSubmit={addService}
              noValidate
            >
              <Field label="Yangi xizmat nomi" error={serviceErrors.name}>
                <Input
                  value={serviceForm.name}
                  error={Boolean(serviceErrors.name)}
                  onChange={(event) =>
                    setServiceForm({ ...serviceForm, name: event.target.value })
                  }
                />
              </Field>
              <div className="shifo-grid">
                <Field label="Davomiylik (daq)" error={serviceErrors.durationMinutes}>
                  <Input
                    type="number"
                    min={5}
                    value={serviceForm.durationMinutes}
                    error={Boolean(serviceErrors.durationMinutes)}
                    onChange={(event) =>
                      setServiceForm({
                        ...serviceForm,
                        durationMinutes: Number(event.target.value),
                      })
                    }
                  />
                </Field>
                <Field label="Narx (UZS)" error={serviceErrors.priceUzs}>
                  <Input
                    type="number"
                    min={0}
                    value={serviceForm.priceUzs}
                    error={Boolean(serviceErrors.priceUzs)}
                    onChange={(event) =>
                      setServiceForm({
                        ...serviceForm,
                        priceUzs: Number(event.target.value),
                      })
                    }
                  />
                </Field>
              </div>
              <Button type="submit" disabled={busy}>
                Xizmat qo'shish
              </Button>
            </form>
          </Card>
        ) : null}

        {tab === "hours" ? (
          <Card>
            <h2>Ish vaqti va tanaffuslar</h2>
            {hoursError ? <Alert tone="danger">{hoursError}</Alert> : null}
            <form className="shifo-stack" onSubmit={saveHours} noValidate>
              {days.map((day, index) => (
                <div key={day.weekday} className="shifo-hours-day">
                  <div className="shifo-hours-day-head">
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
                        setHoursError(null);
                      }}
                    />
                  </div>
                  {day.isOpen ? (
                    <div className="shifo-hours-pairs">
                      <div className="shifo-time-pair" role="group" aria-label="Ish vaqti">
                        <span className="shifo-time-pair-label">Ish vaqti</span>
                        <div className="shifo-time-pair-fields">
                          <Field label="Boshlanish">
                            <TimeSelect
                              ariaLabel={`${WEEKDAYS[day.weekday - 1]} boshlanish`}
                              value={ensureTimeOption(day.startTime, "09:00")}
                              onChange={(startTime) => {
                                const next = [...days];
                                next[index] = { ...day, startTime };
                                setDays(next);
                                setHoursError(null);
                              }}
                            />
                          </Field>
                          <Field label="Tugash">
                            <TimeSelect
                              ariaLabel={`${WEEKDAYS[day.weekday - 1]} tugash`}
                              value={ensureTimeOption(day.endTime, "18:00")}
                              onChange={(endTime) => {
                                const next = [...days];
                                next[index] = { ...day, endTime };
                                setDays(next);
                                setHoursError(null);
                              }}
                            />
                          </Field>
                        </div>
                      </div>
                      <div className="shifo-time-pair" role="group" aria-label="Tanaffus">
                        <span className="shifo-time-pair-label">Tanaffus</span>
                        <div className="shifo-time-pair-fields">
                          <Field label="Boshi">
                            <TimeSelect
                              ariaLabel={`${WEEKDAYS[day.weekday - 1]} tanaffus boshi`}
                              value={ensureTimeOption(day.breaks[0]?.start, "13:00")}
                              onChange={(start) => {
                                const next = [...days];
                                const end = day.breaks[0]?.end ?? "14:00";
                                next[index] = {
                                  ...day,
                                  breaks: [{ start, end }],
                                };
                                setDays(next);
                                setHoursError(null);
                              }}
                            />
                          </Field>
                          <Field label="Oxiri">
                            <TimeSelect
                              ariaLabel={`${WEEKDAYS[day.weekday - 1]} tanaffus oxiri`}
                              value={ensureTimeOption(day.breaks[0]?.end, "14:00")}
                              onChange={(end) => {
                                const next = [...days];
                                const start = day.breaks[0]?.start ?? "13:00";
                                next[index] = {
                                  ...day,
                                  breaks: [{ start, end }],
                                };
                                setDays(next);
                                setHoursError(null);
                              }}
                            />
                          </Field>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              ))}
              <Button type="submit" disabled={busy}>
                Ish vaqtini saqlash
              </Button>
            </form>
          </Card>
        ) : null}
      </div>

      <Modal
        open={Boolean(editing)}
        title="Xizmatni tahrirlash"
        onClose={() => setEditing(null)}
      >
        <form className="shifo-stack" onSubmit={saveEdit} noValidate>
          <Field label="Nomi" error={editErrors.name}>
            <Input
              value={editForm.name}
              error={Boolean(editErrors.name)}
              onChange={(event) =>
                setEditForm({ ...editForm, name: event.target.value })
              }
            />
          </Field>
          <Field label="Davomiylik (daq)" error={editErrors.durationMinutes}>
            <Input
              type="number"
              min={5}
              value={editForm.durationMinutes}
              error={Boolean(editErrors.durationMinutes)}
              onChange={(event) =>
                setEditForm({
                  ...editForm,
                  durationMinutes: Number(event.target.value),
                })
              }
            />
          </Field>
          <Field label="Narx (UZS)" error={editErrors.priceUzs}>
            <Input
              type="number"
              min={0}
              value={editForm.priceUzs}
              error={Boolean(editErrors.priceUzs)}
              onChange={(event) =>
                setEditForm({
                  ...editForm,
                  priceUzs: Number(event.target.value),
                })
              }
            />
          </Field>
          <div className="shifo-service-actions">
            <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
              Bekor qilish
            </Button>
            <Button type="submit" disabled={busy}>
              Saqlash
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleting)}
        title="Xizmatni o'chirish"
        onClose={() => setDeleting(null)}
      >
        <p style={{ marginTop: 0 }}>
          «{deleting?.name}» xizmatini o'chirishni tasdiqlaysizmi? Bu amalni qaytarib
          bo'lmaydi.
        </p>
        <div className="shifo-service-actions">
          <Button type="button" variant="secondary" onClick={() => setDeleting(null)}>
            Bekor qilish
          </Button>
          <Button type="button" variant="danger" disabled={busy} onClick={() => void confirmDelete()}>
            O'chirish
          </Button>
        </div>
      </Modal>
    </AppShell>
  );
}
