"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  MessageCircle,
  Plus,
  Search,
  Settings,
  Users,
} from "lucide-react";
import { ApiError, type ApiClient } from "@shifoai/api-client";
import type {
  Appointment,
  AuthUser,
  ConversationDetail,
  ConversationListItem,
  NotificationSettings,
  Patient,
  PatientDetail,
  Service,
  TodayDashboardResponse,
} from "@shifoai/schemas";
import { CONVERSATION_STATUS_LABEL, UI_STATUS_LABEL } from "@shifoai/schemas";
import { Badge, Button, Field, Input, Switch } from "@shifoai/ui";
import { createWebApiClient } from "../../lib/api";
import { addDaysYmd, formatTashkentTime, tashkentYmd } from "../../lib/appointment-time";
import { formatUzPhoneDisplay } from "../../lib/phone-uz";

type TabId = "today" | "calendar" | "chats" | "patients" | "settings";

const TABS: Array<{ id: TabId; label: string; icon: typeof CalendarDays }> = [
  { id: "today", label: "Bugun", icon: CalendarDays },
  { id: "calendar", label: "Kalendar", icon: CalendarDays },
  { id: "chats", label: "Chatlar", icon: MessageCircle },
  { id: "patients", label: "Bemorlar", icon: Users },
  { id: "settings", label: "Sozlamalar", icon: Settings },
];

function readTab(): TabId {
  if (typeof window === "undefined") return "today";
  const tab = new URLSearchParams(window.location.search).get("tab");
  if (tab === "calendar" || tab === "chats" || tab === "patients" || tab === "settings") {
    return tab;
  }
  return "today";
}

function channelBadge(channel: ConversationListItem["channel"]): { label: string; ig: boolean } {
  if (channel === "instagram") return { label: "Instagram", ig: true };
  if (channel === "telegram_business") return { label: "Telegram", ig: false };
  if (channel === "whatsapp") return { label: "WhatsApp", ig: false };
  return { label: "Demo", ig: false };
}

export function MiniApp() {
  const [tab, setTab] = useState<TabId>("today");
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [gate, setGate] = useState<string | null>(null);
  const api = useMemo(() => createWebApiClient(accessToken), [accessToken]);

  const applySession = useCallback((token: string, nextUser: AuthUser) => {
    setAccessToken(token);
    setUser(nextUser);
    setGate(null);
  }, []);

  useEffect(() => {
    setTab(readTab());
    const webApp = window.Telegram?.WebApp;
    webApp?.ready();
    webApp?.expand();
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function bootstrap(): Promise<void> {
      const initData = window.Telegram?.WebApp?.initData?.trim() ?? "";
      try {
        if (initData) {
          const session = await createWebApiClient().loginTelegramMiniApp({ initData });
          if (!cancelled) applySession(session.accessToken, session.user);
          return;
        }
        try {
          const refreshed = await createWebApiClient().refresh();
          if (!cancelled) applySession(refreshed.accessToken, refreshed.user);
          return;
        } catch {
          if (!cancelled) {
            setGate(
              "ShifoAI Mini ilovasini ochish uchun Shifokor botidagi «ShifoAI’ni ochish» tugmasini bosing.",
            );
          }
        }
      } catch (error) {
        if (!cancelled) {
          setGate(
            error instanceof ApiError
              ? error.message
              : "Mini ilovaga kirib bo'lmadi. Botdan qayta oching.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [applySession]);

  if (loading) {
    return (
      <div className="shifo-mini">
        <header className="shifo-mini-top">
          <p>Telegram mini-ilova</p>
          <h1>ShifoAI</h1>
        </header>
        <div className="shifo-mini-gate">Yuklanmoqda…</div>
      </div>
    );
  }

  if (!accessToken || !user) {
    return (
      <div className="shifo-mini">
        <header className="shifo-mini-top">
          <p>Telegram mini-ilova</p>
          <h1>ShifoAI</h1>
        </header>
        <div className="shifo-mini-gate">
          <p>{gate ?? "Kirish talab qilinadi."}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="shifo-mini">
      <header className="shifo-mini-top">
        <p>Toshkent (UTC+5)</p>
        <h1>{TABS.find((item) => item.id === tab)?.label ?? user.fullName}</h1>
      </header>
      <main className="shifo-mini-body" id="content">
        {tab === "today" ? <TodayTab api={api} /> : null}
        {tab === "calendar" ? <CalendarTab api={api} /> : null}
        {tab === "chats" ? <ChatsTab api={api} /> : null}
        {tab === "patients" ? <PatientsTab api={api} /> : null}
        {tab === "settings" ? <SettingsTab api={api} /> : null}
      </main>
      <nav className="shifo-mini-nav" aria-label="Mini ilova bo'limlari">
        {TABS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={tab === item.id ? "page" : undefined}
              onClick={() => setTab(item.id)}
            >
              <Icon size={18} aria-hidden="true" />
              {item.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

function TodayTab({ api }: { api: ApiClient }) {
  const [dashboard, setDashboard] = useState<TodayDashboardResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setDashboard(await api.getTodayDashboard());
  }, [api]);

  useEffect(() => {
    void reload().catch(() => setError("Bugungi ma'lumotni yuklab bo'lmadi."));
  }, [reload]);

  async function setStatus(
    appointment: Appointment,
    status: "keldi" | "kelmadi" | "bekor",
  ): Promise<void> {
    try {
      await api.updateAppointmentStatus(appointment.id, { status });
      await reload();
    } catch {
      setError("Holatni yangilab bo'lmadi.");
    }
  }

  if (error) return <div className="shifo-mini-empty">{error}</div>;
  if (!dashboard) return <div className="shifo-mini-empty">Yuklanmoqda…</div>;

  return (
    <>
      <div className="shifo-mini-kpis">
        <div className="shifo-mini-kpi">
          <span>Bugun</span>
          <strong>{dashboard.kpis.totalToday}</strong>
        </div>
        <div className="shifo-mini-kpi">
          <span>Keldi</span>
          <strong>{dashboard.kpis.completed}</strong>
        </div>
        <div className="shifo-mini-kpi">
          <span>Kutilmoqda</span>
          <strong>{dashboard.kpis.waiting}</strong>
        </div>
      </div>
      <section className="shifo-mini-card">
        {dashboard.appointments.length === 0 ? (
          <p className="shifo-muted">Bugun qabul yo&apos;q.</p>
        ) : (
          dashboard.appointments.map((appt) => (
            <AppointmentRow key={appt.id} appointment={appt} onStatus={setStatus} />
          ))
        )}
      </section>
    </>
  );
}

function CalendarTab({ api }: { api: ApiClient }) {
  const [date, setDate] = useState(tashkentYmd());
  const [items, setItems] = useState<Appointment[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const result = await api.listAppointments({
      from: `${date}T00:00:00+05:00`,
      to: `${addDaysYmd(date, 1)}T00:00:00+05:00`,
    });
    setItems(result.items);
  }, [api, date]);

  useEffect(() => {
    void reload().catch(() => setError("Kalendarni yuklab bo'lmadi."));
  }, [reload]);

  async function setStatus(
    appointment: Appointment,
    status: "keldi" | "kelmadi" | "bekor",
  ): Promise<void> {
    try {
      await api.updateAppointmentStatus(appointment.id, { status });
      await reload();
    } catch {
      setError("Holatni yangilab bo'lmadi.");
    }
  }

  return (
    <>
      <div className="shifo-mini-card">
        <Field label="Sana">
          <Input
            className="shifo-mini-date"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </Field>
        <div className="shifo-mini-actions">
          <Button type="button" onClick={() => setOpen(true)}>
            <Plus size={16} aria-hidden="true" />
            Yangi qabul
          </Button>
        </div>
      </div>
      {error ? <div className="shifo-mini-empty">{error}</div> : null}
      <section className="shifo-mini-card">
        {items.length === 0 ? (
          <p className="shifo-muted">Bu kunda qabul yo&apos;q.</p>
        ) : (
          items.map((appt) => (
            <AppointmentRow key={appt.id} appointment={appt} onStatus={setStatus} />
          ))
        )}
      </section>
      {open ? (
        <NewAppointmentSheet
          api={api}
          date={date}
          onClose={() => setOpen(false)}
          onSaved={async () => {
            setOpen(false);
            await reload();
          }}
        />
      ) : null}
    </>
  );
}

function AppointmentRow({
  appointment,
  onStatus,
}: {
  appointment: Appointment;
  onStatus: (appointment: Appointment, status: "keldi" | "kelmadi" | "bekor") => Promise<void>;
}) {
  return (
    <div className="shifo-mini-row">
      <div>
        <strong>{formatTashkentTime(appointment.startAt)}</strong>
      </div>
      <div className="shifo-mini-row-main">
        <strong>{appointment.patientName ?? "Bemor"}</strong>
        <span>{appointment.serviceName ?? "Xizmat"}</span>
        <Badge tone={appointment.status}>{UI_STATUS_LABEL[appointment.status]}</Badge>
        {appointment.status !== "keldi" && appointment.status !== "bekor" ? (
          <div className="shifo-mini-actions">
            <Button
              type="button"
              variant="secondary"
              onClick={() => void onStatus(appointment, "keldi")}
            >
              Keldi
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => void onStatus(appointment, "kelmadi")}
            >
              Kelmadi
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => void onStatus(appointment, "bekor")}
            >
              Bekor qilish
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function NewAppointmentSheet({
  api,
  date,
  onClose,
  onSaved,
}: {
  api: ApiClient;
  date: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [patientId, setPatientId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [startAt, setStartAt] = useState("");
  const [slots, setSlots] = useState<Array<{ startAt: string; endAt: string }>>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const [patientList, serviceList] = await Promise.all([
        api.listPatients({ limit: 50, q }),
        api.listServices(),
      ]);
      setPatients(patientList.items);
      const active = serviceList.filter((item) => item.isActive);
      setServices(active);
      if (!serviceId && active[0]) setServiceId(active[0].id);
    })().catch(() => setError("Ma'lumotlarni yuklab bo'lmadi."));
  }, [api, q, serviceId]);

  useEffect(() => {
    if (!serviceId) return;
    void api
      .getAppointmentSlots({ date, serviceId })
      .then((result) => setSlots(result.slots))
      .catch(() => setSlots([]));
  }, [api, date, serviceId]);

  async function onSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!patientId || !serviceId || !startAt) {
      setError("Bemor, xizmat va vaqtni tanlang.");
      return;
    }
    setBusy(true);
    try {
      await api.createAppointment({
        patientId,
        serviceId,
        startAt,
        source: "manual",
      });
      await onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Qabulni saqlab bo'lmadi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shifo-mini-card">
      <form className="shifo-stack" onSubmit={(event) => void onSubmit(event)}>
        <h2>Yangi qabul</h2>
        {error ? <p className="shifo-muted">{error}</p> : null}
        <Field label="Bemor qidirish">
          <Input value={q} onChange={(event) => setQ(event.target.value)} />
        </Field>
        <Field label="Bemor">
          <select
            className="shifo-input"
            value={patientId}
            onChange={(event) => setPatientId(event.target.value)}
          >
            <option value="">Tanlang</option>
            {patients.map((patient) => (
              <option key={patient.id} value={patient.id}>
                {patient.fullName}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Xizmat">
          <select
            className="shifo-input"
            value={serviceId}
            onChange={(event) => setServiceId(event.target.value)}
          >
            {services.map((service) => (
              <option key={service.id} value={service.id}>
                {service.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="shifo-mini-actions">
          {slots.map((slot) => (
            <Button
              key={slot.startAt}
              type="button"
              variant={startAt === slot.startAt ? "primary" : "secondary"}
              onClick={() => setStartAt(slot.startAt)}
            >
              {formatTashkentTime(slot.startAt)}
            </Button>
          ))}
        </div>
        <div className="shifo-mini-actions">
          <Button type="submit" disabled={busy}>
            Saqlash
          </Button>
          <Button type="button" variant="secondary" onClick={onClose}>
            Yopish
          </Button>
        </div>
      </form>
    </div>
  );
}

function ChatsTab({ api }: { api: ApiClient }) {
  const [items, setItems] = useState<ConversationListItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [reply, setReply] = useState("");
  const [error, setError] = useState<string | null>(null);

  const reloadList = useCallback(async () => {
    const result = await api.listConversations();
    setItems(result.items);
  }, [api]);

  useEffect(() => {
    void reloadList().catch(() => setError("Chatlarni yuklab bo'lmadi."));
  }, [reloadList]);

  useEffect(() => {
    if (!selectedId) return;
    void api
      .getConversation(selectedId)
      .then(setDetail)
      .catch(() => setError("Suhbatni ochib bo'lmadi."));
  }, [api, selectedId]);

  async function sendReply(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!selectedId || !reply.trim()) return;
    try {
      await api.replyToConversation(selectedId, { body: reply.trim() });
      setReply("");
      setDetail(await api.getConversation(selectedId));
    } catch {
      setError("Javob yuborilmadi.");
    }
  }

  async function toggleAi(mode: "HANDED_OFF" | "AI_ACTIVE"): Promise<void> {
    if (!selectedId) return;
    try {
      await api.toggleConversationHandoff(selectedId, { mode });
      setDetail(await api.getConversation(selectedId));
      await reloadList();
    } catch {
      setError("Holatni o'zgartirib bo'lmadi.");
    }
  }

  if (selectedId && detail) {
    return (
      <section className="shifo-mini-card">
        <div className="shifo-mini-actions">
          <Button type="button" variant="secondary" onClick={() => setSelectedId(null)}>
            Orqaga
          </Button>
          {detail.status === "handed_off" ? (
            <Button type="button" onClick={() => void toggleAi("AI_ACTIVE")}>
              AI ni yoqish
            </Button>
          ) : (
            <Button type="button" variant="secondary" onClick={() => void toggleAi("HANDED_OFF")}>
              AI ni pauza
            </Button>
          )}
        </div>
        <p>
          <strong>{detail.patientName ?? detail.externalUserName ?? "Suhbat"}</strong>
        </p>
        <div className="shifo-mini-thread">
          {detail.messages.map((message) => (
            <div
              key={message.id}
              className={`shifo-mini-bubble${message.direction === "outbound" ? " shifo-mini-bubble-out" : ""}`}
            >
              {message.body ?? ""}
            </div>
          ))}
        </div>
        <form className="shifo-stack" onSubmit={(event) => void sendReply(event)}>
          <Input
            value={reply}
            onChange={(event) => setReply(event.target.value)}
            placeholder="Javob yozing"
          />
          <Button type="submit">Yuborish</Button>
        </form>
      </section>
    );
  }

  return (
    <section className="shifo-mini-card">
      {error ? <p className="shifo-muted">{error}</p> : null}
      {items.length === 0 ? (
        <p className="shifo-muted">Hozircha chat yo&apos;q.</p>
      ) : (
        items.map((item) => {
          const badge = channelBadge(item.channel);
          return (
            <button
              key={item.id}
              type="button"
              className="shifo-mini-row"
              onClick={() => setSelectedId(item.id)}
              style={{ width: "100%", background: "transparent", borderLeft: 0, borderRight: 0, borderTop: 0 }}
            >
              <div className="shifo-mini-row-main" style={{ textAlign: "left" }}>
                <strong>{item.patientName ?? item.externalUserName ?? "Noma'lum"}</strong>
                <span>{item.preview ?? CONVERSATION_STATUS_LABEL[item.status]}</span>
                <span className={`shifo-mini-chip${badge.ig ? " shifo-mini-chip-ig" : ""}`}>
                  {badge.label}
                </span>
              </div>
            </button>
          );
        })
      )}
    </section>
  );
}

function PatientsTab({ api }: { api: ApiClient }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Patient[]>([]);
  const [detail, setDetail] = useState<PatientDetail | null>(null);
  const [visits, setVisits] = useState<Appointment[]>([]);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const result = await api.listPatients({ q, limit: 40 });
    setItems(result.items);
  }, [api, q]);

  useEffect(() => {
    void reload().catch(() => setError("Bemorlarni yuklab bo'lmadi."));
  }, [reload]);

  async function openPatient(id: string): Promise<void> {
    try {
      const [next, history] = await Promise.all([
        api.getPatient(id),
        api.listAppointments({ patientId: id }),
      ]);
      setDetail(next);
      setVisits(history.items);
    } catch {
      setError("Bemor kartasini ochib bo'lmadi.");
    }
  }

  if (detail) {
    return (
      <section className="shifo-mini-card">
        <Button type="button" variant="secondary" onClick={() => setDetail(null)}>
          Orqaga
        </Button>
        <h2>{detail.fullName}</h2>
        <p className="shifo-muted">{formatUzPhoneDisplay(detail.phoneE164)}</p>
        {detail.allergies ? <p>Allergiya: {detail.allergies}</p> : null}
        {detail.medicalNotes ? <p>{detail.medicalNotes}</p> : null}
        <h3>Tashriflar</h3>
        {visits.length === 0 ? (
          <p className="shifo-muted">Tashrif yo&apos;q.</p>
        ) : (
          visits.slice(0, 12).map((visit) => (
            <div key={visit.id} className="shifo-mini-row">
              <div className="shifo-mini-row-main">
                <strong>{formatTashkentTime(visit.startAt)}</strong>
                <span>
                  {visit.serviceName ?? "Xizmat"} · {UI_STATUS_LABEL[visit.status]}
                </span>
              </div>
            </div>
          ))
        )}
        {detail.notes.length > 0 ? (
          <>
            <h3>Izohlar</h3>
            {detail.notes.map((note) => (
              <p key={note.id}>{note.body}</p>
            ))}
          </>
        ) : null}
      </section>
    );
  }

  return (
    <>
      <div className="shifo-mini-card">
        <Field label="Qidiruv">
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Search size={18} aria-hidden="true" />
            <Input
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder="Ism yoki telefon"
            />
          </div>
        </Field>
      </div>
      <section className="shifo-mini-card">
        {error ? <p className="shifo-muted">{error}</p> : null}
        {items.map((patient) => (
          <button
            key={patient.id}
            type="button"
            className="shifo-mini-row"
            onClick={() => void openPatient(patient.id)}
            style={{ width: "100%", background: "transparent", borderLeft: 0, borderRight: 0, borderTop: 0 }}
          >
            <div className="shifo-mini-row-main" style={{ textAlign: "left" }}>
              <strong>{patient.fullName}</strong>
              <span>{formatUzPhoneDisplay(patient.phoneE164)}</span>
            </div>
          </button>
        ))}
      </section>
    </>
  );
}

function SettingsTab({ api }: { api: ApiClient }) {
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void api
      .getNotificationSettings()
      .then(setSettings)
      .catch(() => setMessage("Sozlamalarni yuklab bo'lmadi."));
  }, [api]);

  async function save(next: NotificationSettings): Promise<void> {
    setSettings(next);
    try {
      const saved = await api.updateNotificationSettings({
        notifyOnBooking: next.notifyOnBooking,
        notifyOnHandoff: next.notifyOnHandoff,
        notifyOnEmergency: next.notifyOnEmergency,
        aiEnabled: next.aiEnabled,
      });
      setSettings(saved);
    } catch {
      setMessage("Sozlamani saqlab bo'lmadi.");
    }
  }

  async function sendTest(): Promise<void> {
    try {
      const result = await api.testNotificationSettings();
      setMessage(result.message);
    } catch {
      setMessage("Test xabar yuborilmadi.");
    }
  }

  if (!settings) return <div className="shifo-mini-empty">{message ?? "Yuklanmoqda…"}</div>;

  return (
    <section className="shifo-mini-card shifo-stack">
      {message ? <p className="shifo-muted">{message}</p> : null}
      <Switch
        label="AI yoqilgan"
        checked={settings.aiEnabled}
        onChange={(aiEnabled) => void save({ ...settings, aiEnabled })}
      />
      <Switch
        label="Yangi qabul"
        checked={settings.notifyOnBooking}
        onChange={(notifyOnBooking) => void save({ ...settings, notifyOnBooking })}
      />
      <Switch
        label="Shifokorga uzatish"
        checked={settings.notifyOnHandoff}
        onChange={(notifyOnHandoff) => void save({ ...settings, notifyOnHandoff })}
      />
      <Switch
        label="103 shoshilinch holat"
        checked={settings.notifyOnEmergency}
        onChange={(notifyOnEmergency) => void save({ ...settings, notifyOnEmergency })}
      />
      <Button type="button" variant="secondary" onClick={() => void sendTest()}>
        Test xabar yuborish
      </Button>
    </section>
  );
}
