"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CreditCard, Plus, Search, Users, Wallet, AlertTriangle } from "lucide-react";
import { Alert, Button, Field, Input, Modal, Switch } from "@shifoai/ui";
import type { AdminClinicListResponse, ClinicPlan } from "@shifoai/schemas";
import { ApiError } from "@shifoai/api-client";
import {
  AdminBadge,
  AdminShell,
  planLabel,
  statusLabel,
  statusTone,
  usd,
} from "../../components/admin-shell";
import { AdminClinicsSkeleton } from "../../components/skeletons";
import { useAdminAuth } from "../../lib/admin-auth";

const FILTERS = [
  { id: "all", label: "Barchasi" },
  { id: "active", label: "Faol" },
  { id: "trial", label: "Sinovda" },
  { id: "suspended", label: "To‘xtatilgan" },
] as const;

export default function AdminHomePage() {
  const { api, admin } = useAdminAuth();
  const [data, setData] = useState<AdminClinicListResponse | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  async function load(nextPage = page): Promise<void> {
    try {
      const result = await api.adminListClinics({ q, filter, page: nextPage, pageSize: 6 });
      setData(result);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Ro'yxat yuklanmadi");
    }
  }

  useEffect(() => {
    if (admin) void load(1);
  }, [admin, filter]);

  const range = useMemo(() => {
    if (!data || data.total === 0) return "0 / 0 ta kabinet";
    const start = (data.page - 1) * data.pageSize + 1;
    const end = Math.min(data.total, data.page * data.pageSize);
    return `${start}–${end} / ${data.total} ta kabinet`;
  }, [data]);

  return (
    <AdminShell>
      <div className="admin-header">
        <h1>Shifokorlar / Kabinetlar</h1>
        <Button type="button" onClick={() => setOpen(true)}>
          <Plus size={16} /> Yangi shifokor / kabinet qo‘shish
        </Button>
      </div>
      <div className="admin-toolbar">
        <form
          className="admin-search"
          onSubmit={(event) => {
            event.preventDefault();
            setPage(1);
            void load(1);
          }}
        >
          <Search size={18} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Shifokor yoki kabinet qidirish"
          />
        </form>
        <div className="admin-filters">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="admin-filter"
              aria-pressed={filter === item.id}
              onClick={() => {
                setFilter(item.id);
                setPage(1);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!data ? (
        <AdminClinicsSkeleton />
      ) : (
        <>
      <section className="admin-kpis">
        <article className="admin-kpi">
          <div className="admin-kpi-top">
            <span>Faol kabinetlar</span>
            <Users size={18} />
          </div>
          <strong>{data?.kpis.activeClinics ?? "—"}</strong>
          <small>+{data?.kpis.activeClinicsDeltaWeek ?? 0} bu hafta</small>
        </article>
        <article className="admin-kpi">
          <div className="admin-kpi-top">
            <span>Bugungi AI xarajati</span>
            <Wallet size={18} />
          </div>
          <strong>{data ? usd(data.kpis.todayCostUsd) : "—"}</strong>
          <small>umumiy limitdan {data?.kpis.todayLimitPct ?? 0}%</small>
        </article>
        <article className="admin-kpi">
          <div className="admin-kpi-top">
            <span>Oylik AI xarajati</span>
            <CreditCard size={18} />
          </div>
          <strong>{data ? usd(data.kpis.monthCostUsd) : "—"}</strong>
          <small>{data?.kpis.clinicCount ?? 0} ta kabinet</small>
        </article>
        <article className="admin-kpi admin-kpi-alert">
          <div className="admin-kpi-top">
            <span>Xato webhook / job</span>
            <AlertTriangle size={18} />
          </div>
          <strong>{data?.kpis.attentionCount ?? "—"}</strong>
          <small>oxirgi 24 soat</small>
        </article>
      </section>
      <section className="admin-card">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Shifokor / kabinet</th>
              <th>Tarif / sinov</th>
              <th>Telegram</th>
              <th>AI</th>
              <th>Oylik AI xarajati</th>
              <th>Status</th>
              <th>Amal</th>
            </tr>
          </thead>
          <tbody>
            {(data?.items ?? []).map((row) => (
              <tr key={row.id}>
                <td>
                  <div className="admin-clinic-name">{row.name}</div>
                  <div className="admin-clinic-doctor">{row.doctorName}</div>
                </td>
                <td>{planLabel(row.plan, row.trialDaysLeft)}</td>
                <td>
                  <span className={`admin-dot ${row.telegramConnected ? "admin-dot-on" : "admin-dot-off"}`}>
                    {row.telegramConnected ? "Ulangan" : "Uzilgan"}
                  </span>
                </td>
                <td>
                  <Switch
                    checked={row.aiEnabled}
                    hideLabel
                    label={row.aiEnabled ? "Yoqilgan" : "O‘chirilgan"}
                    onChange={(next) => {
                      void api.adminUpdateClinic(row.id, { aiEnabled: next }).then(() => load());
                    }}
                  />
                  <span className="admin-muted">{row.aiEnabled ? " Yoqilgan" : " O‘chirilgan"}</span>
                </td>
                <td>
                  {usd(row.monthCostUsd)} / {usd(row.monthLimitUsd)}
                </td>
                <td>
                  <AdminBadge tone={statusTone(row.status)}>{statusLabel(row.status)}</AdminBadge>
                </td>
                <td>
                  <Link className="admin-open" href={`/admin/clinics/${row.id}`}>
                    Ochish →
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="admin-footer">
          <span>{range}</span>
          <Button
            type="button"
            variant="secondary"
            disabled={!data || data.page * data.pageSize >= data.total}
            onClick={() => {
              const next = page + 1;
              setPage(next);
              void load(next);
            }}
          >
            Keyingi
          </Button>
        </div>
      </section>
        </>
      )}
      <CreateClinicModal
        open={open}
        onClose={() => setOpen(false)}
        onCreated={() => {
          setOpen(false);
          void load(1);
        }}
      />
    </AdminShell>
  );
}

function CreateClinicModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const { api } = useAdminAuth();
  const [doctorName, setDoctorName] = useState("");
  const [clinicName, setClinicName] = useState("");
  const [login, setLogin] = useState("");
  const [plan, setPlan] = useState<ClinicPlan>("trial");
  const [limit, setLimit] = useState("5.00");
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ login: string; password: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const result = await api.adminCreateClinic({
        doctorName,
        clinicName: clinicName.trim() || undefined,
        login,
        plan,
        dailyAiUsdLimit: Number(limit),
      });
      setCreated({ login: result.login, password: result.oneTimePassword });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Kabinet yaratilmadi");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      title={created ? "Kabinet yaratildi" : "Yangi shifokor / kabinet qo‘shish"}
      onClose={() => {
        setCreated(null);
        onClose();
        if (created) onCreated();
      }}
    >
      {created ? (
        <div className="admin-stack">
          <Alert tone="warning" title="Bir martalik parol">
            Bu parol faqat hozir ko‘rsatiladi. Uni shifokorga xavfsiz yetkazing. Qayta ko‘rsatilmaydi.
          </Alert>
          <p>
            Login: <strong>{created.login}</strong>
          </p>
          <p>
            Parol: <code>{created.password}</code>
          </p>
          <Button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(created.password);
            }}
          >
            Nusxa olish
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setCreated(null);
              onCreated();
            }}
          >
            Yopish
          </Button>
        </div>
      ) : (
        <form className="admin-stack" onSubmit={(event) => void submit(event)}>
          <p className="admin-muted">Shifokor telefon raqami orqali kirish havolasini oladi.</p>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Field label="Shifokor F.I.Sh. *">
            <Input
              value={doctorName}
              onChange={(e) => setDoctorName(e.target.value)}
              placeholder="Masalan: Karimov Aziz"
              required
            />
          </Field>
          <Field label="Kabinet nomi (ixtiyoriy)">
            <Input
              value={clinicName}
              onChange={(e) => setClinicName(e.target.value)}
              placeholder="Masalan: Nur Dental"
            />
          </Field>
          <Field label="Telefon yoki email (kirish uchun) *">
            <Input
              value={login}
              onChange={(e) => setLogin(e.target.value)}
              placeholder="+998 90 123 45 67"
              required
            />
          </Field>
          <div>
            <div className="admin-muted">Tarif</div>
            <div className="admin-plan">
              {(
                [
                  ["trial", "Sinov · 14 kun"],
                  ["start", "Start"],
                  ["pro", "Pro"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={plan === id}
                  onClick={() => setPlan(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <Field label="Kunlik AI xarajat limiti (USD)">
            <Input value={limit} onChange={(e) => setLimit(e.target.value)} />
          </Field>
          <div className="admin-header">
            <span />
            <div style={{ display: "flex", gap: 8 }}>
              <Button type="button" variant="secondary" onClick={onClose}>
                Bekor qilish
              </Button>
              <Button type="submit" loading={busy}>Kabinet yaratish</Button>
            </div>
          </div>
        </form>
      )}
    </Modal>
  );
}
