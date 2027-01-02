"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Bot, Shield } from "lucide-react";
import { Alert, Button, Field, Input, Modal, Switch, Textarea } from "@shifoai/ui";
import type { AdminClinicDetail, AdminSupportAction, ClinicPlan } from "@shifoai/schemas";
import { ApiError } from "@shifoai/api-client";
import {
  AdminBadge,
  AdminShell,
  statusLabel,
  statusTone,
  usd,
} from "../../../../components/admin-shell";
import { AdminDetailSkeleton } from "../../../../components/skeletons";
import { useAdminAuth } from "../../../../lib/admin-auth";

const SUPPORT: Array<{ action: AdminSupportAction; title: string; button: string; warning: string }> = [
  {
    action: "reset_password",
    title: "Doktor parolini tiklash",
    button: "Parolni tiklash",
    warning: "Yangi bir martalik parol yaratiladi va eski sessiyalar yopiladi.",
  },
  {
    action: "unlock_account",
    title: "Bloklangan akkauntni ochish",
    button: "Akkauntni ochish",
    warning: "Kirish blokirovkasi olib tashlanadi.",
  },
  {
    action: "reset_2fa",
    title: "Ikki bosqichli kirishni (2FA) tiklash",
    button: "2FA‘ni tiklash",
    warning: "Shifokor qayta kirishda 2FA‘ni boshidan sozlaydi.",
  },
  {
    action: "unlink_telegram",
    title: "Telegram bog‘lanishini uzish",
    button: "Uzish",
    warning: "Shifokor Telegram Mini App orqali kira olmaydi, qayta ulash kerak bo‘ladi.",
  },
];

export default function AdminClinicDetailPage() {
  const params = useParams<{ id: string }>();
  const { api, admin } = useAdminAuth();
  const [clinic, setClinic] = useState<AdminClinicDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<ClinicPlan>("trial");
  const [trial, setTrial] = useState("");
  const [usdLimit, setUsdLimit] = useState("5");
  const [tokenLimit, setTokenLimit] = useState("500000");
  const [monthLimit, setMonthLimit] = useState("50");
  const [runLimit, setRunLimit] = useState("500");
  const [support, setSupport] = useState<(typeof SUPPORT)[number] | null>(null);

  async function load(): Promise<void> {
    try {
      const detail = await api.adminGetClinic(params.id);
      setClinic(detail);
      setPlan(detail.plan);
      setTrial(detail.trialEndsAt ? detail.trialEndsAt.slice(0, 10) : "");
      setUsdLimit(detail.dailyAiUsdLimit.toFixed(2));
      setTokenLimit(String(detail.dailyAiTokenLimit));
      setMonthLimit(String(detail.monthlyAiUsdLimit));
      setRunLimit(String(detail.dailyAiRunLimit));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Kabinet yuklanmadi");
    }
  }

  useEffect(() => {
    if (admin) void load();
  }, [admin, params.id]);

  async function save(): Promise<void> {
    if (!clinic) return;
    const updated = await api.adminUpdateClinic(clinic.id, {
      plan,
      trialEndsAt: trial ? new Date(`${trial}T00:00:00.000Z`).toISOString() : null,
      dailyAiUsdLimit: Number(usdLimit),
      dailyAiTokenLimit: Number(tokenLimit),
      monthlyAiUsdLimit: Number(monthLimit),
      dailyAiRunLimit: Number(runLimit),
    });
    setClinic(updated);
  }

  const pct =
    clinic && clinic.dailyAiUsdLimit > 0
      ? Math.min(100, Math.round((clinic.todayCostUsd / clinic.dailyAiUsdLimit) * 100))
      : 0;

  return (
    <AdminShell>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {clinic ? (
        <>
          <div>
            <div className="admin-breadcrumb">
              <Link href="/admin">Kabinetlar</Link>
              <span>/</span>
              <span>{clinic.name}</span>
            </div>
            <div className="admin-header">
              <div>
                <h1>
                  {clinic.name}{" "}
                  <AdminBadge tone={statusTone(clinic.status)}>{statusLabel(clinic.status)}</AdminBadge>
                </h1>
                <p className="admin-muted">
                  {clinic.doctorName} · {clinic.plan === "trial" ? "Sinov" : clinic.plan === "pro" ? "Pro" : "Start"} tarif ·
                  Telegram {clinic.telegramConnected ? "ulangan" : "uzilgan"}
                </p>
              </div>
              <span className="admin-muted">ID: {clinic.id}</span>
            </div>
          </div>
          <div className="admin-banner">
            <Shield size={18} />
            O‘RQ-1125: bu panelda bemorlarning shaxsiy ma‘lumotlari va yozishmalari ko‘rinmaydi.
          </div>
          <div className="admin-detail-grid">
            <div className="admin-stack">
              <section className="admin-panel">
                <h2>Holat va tarif</h2>
                <div className="admin-support-row">
                  <div>
                    <div className="admin-muted">Joriy holat</div>
                    <AdminBadge tone={statusTone(clinic.status)}>{statusLabel(clinic.status)}</AdminBadge>
                  </div>
                  <Button
                    type="button"
                    variant="danger"
                    onClick={() =>
                      void api
                        .adminUpdateClinic(clinic.id, {
                          status: clinic.status === "suspended" ? "active" : "suspended",
                        })
                        .then(setClinic)
                    }
                  >
                    {clinic.status === "suspended" ? "Qayta yoqish" : "Vaqtincha to‘xtatish"}
                  </Button>
                </div>
                <Field label="Tarif">
                  <select
                    className="shifo-input"
                    value={plan}
                    onChange={(e) => setPlan(e.target.value as ClinicPlan)}
                  >
                    <option value="trial">Sinov</option>
                    <option value="start">Start</option>
                    <option value="pro">Pro</option>
                  </select>
                </Field>
                <Field label="Sinov muddati">
                  <div style={{ display: "flex", gap: 8 }}>
                    <Input type="date" value={trial} onChange={(e) => setTrial(e.target.value)} />
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() =>
                        void api.adminUpdateClinic(clinic.id, { extendTrialDays: 7 }).then((next) => {
                          setClinic(next);
                          setTrial(next.trialEndsAt ? next.trialEndsAt.slice(0, 10) : "");
                        })
                      }
                    >
                      +7 kun
                    </Button>
                  </div>
                </Field>
                <p className="admin-muted">Sinov tugagach, kabinet tarif tanlamasa AI to‘xtatiladi.</p>
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <Button type="button" onClick={() => void save()}>
                    O‘zgarishlarni saqlash
                  </Button>
                </div>
              </section>
              <section className="admin-panel">
                <h2>Support amallari (auditga yoziladi)</h2>
                <p className="admin-muted">Har bir amal sabab ko‘rsatilib audit jurnaliga yoziladi.</p>
                {SUPPORT.map((item) => (
                  <div className="admin-support-row" key={item.action}>
                    <span>{item.title}</span>
                    <Button type="button" variant="secondary" onClick={() => setSupport(item)}>
                      {item.button}
                    </Button>
                  </div>
                ))}
              </section>
            </div>
            <section className="admin-panel">
              <h2>AI va funksiyalar</h2>
              <div className="admin-kill">
                <Bot size={22} />
                <div style={{ flex: 1 }}>
                  <strong>AI administrator</strong>{" "}
                  <AdminBadge tone={clinic.aiEnabled ? "success" : "neutral"}>
                    {clinic.aiEnabled ? "Yoqilgan" : "O‘chirilgan"}
                  </AdminBadge>
                  <div className="admin-muted">O‘chirilsa, bot bemor xabarlariga javob bermaydi.</div>
                </div>
                <Switch
                  checked={clinic.aiEnabled}
                  hideLabel
                  label="AI administrator"
                  onChange={(next) =>
                    void api.adminUpdateClinic(clinic.id, { aiEnabled: next }).then(setClinic)
                  }
                />
              </div>
              <strong>Kunlik limitlar</strong>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                <Field label="Kunlik xarajat limiti ($)">
                  <Input value={usdLimit} onChange={(e) => setUsdLimit(e.target.value)} />
                </Field>
                <Field label="Kunlik token limiti">
                  <Input value={tokenLimit} onChange={(e) => setTokenLimit(e.target.value)} />
                </Field>
                <Field label="Kunlik savol limiti">
                  <Input value={runLimit} onChange={(e) => setRunLimit(e.target.value)} />
                </Field>
                <Field label="Oylik USD limit">
                  <Input value={monthLimit} onChange={(e) => setMonthLimit(e.target.value)} />
                </Field>
              </div>
              <div>
                <div className="admin-muted">
                  Bugun: {usd(clinic.todayCostUsd)} / {usd(clinic.dailyAiUsdLimit)} · {pct}%
                </div>
                <div className="admin-progress">
                  <span style={{ width: `${pct}%` }} />
                </div>
              </div>
              <strong>Funksiyalar</strong>
              <p className="admin-muted">
                Har bir funksiya tarif standarti yoki qo‘lda o‘zgartirish bilan ishlaydi. O‘zgarish serverda majburiy.
              </p>
              {clinic.features.map((feature) => (
                <div className="admin-flag-row" key={feature.key}>
                  <div>
                    <div>
                      {feature.label}{" "}
                      <AdminBadge tone={feature.source === "override" ? "warning" : "neutral"}>
                        {feature.source === "override" ? "Qo‘lda o‘zgartirilgan" : "Tarif bo‘yicha"}
                      </AdminBadge>
                    </div>
                    <div className="admin-muted">{feature.description}</div>
                    {feature.source === "override" ? (
                      <button
                        type="button"
                        className="admin-open"
                        onClick={() =>
                          void api.adminResetClinicFeature(clinic.id, { key: feature.key }).then(setClinic)
                        }
                      >
                        Tarif standartiga qaytarish
                      </button>
                    ) : null}
                  </div>
                  <Switch
                    checked={feature.enabled}
                    hideLabel
                    label={feature.label}
                    onChange={(next) =>
                      void api
                        .adminSetClinicFeature(clinic.id, { key: feature.key, enabled: next })
                        .then(setClinic)
                    }
                  />
                </div>
              ))}
            </section>
          </div>
          {support ? (
            <SupportModal
              clinicName={clinic.name}
              item={support}
              onClose={() => setSupport(null)}
              onDone={() => {
                setSupport(null);
                void load();
              }}
            />
          ) : null}
        </>
      ) : (
        <AdminDetailSkeleton />
      )}
    </AdminShell>
  );
}

function SupportModal({
  clinicName,
  item,
  onClose,
  onDone,
}: {
  clinicName: string;
  item: (typeof SUPPORT)[number];
  onClose: () => void;
  onDone: () => void;
}) {
  const { api } = useAdminAuth();
  const params = useParams<{ id: string }>();
  const [reason, setReason] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState<string | null>(null);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (reason.trim().length < 10 || !consent) {
      setError("Sabab kamida 10 ta belgi va rozilik talab qilinadi.");
      return;
    }
    try {
      const result = await api.adminSupport(params.id, {
        action: item.action,
        reason: reason.trim(),
        doctorConsented: true,
      });
      if (result.oneTimePassword) {
        setPassword(result.oneTimePassword);
      } else {
        onDone();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Amal bajarilmadi");
    }
  }

  return (
    <Modal open title={`${item.title} — ${clinicName}`} onClose={onClose}>
      {password ? (
        <div className="admin-stack">
          <Alert tone="warning" title="Bir martalik parol">
            Bu parol faqat hozir ko‘rsatiladi.
          </Alert>
          <code>{password}</code>
          <Button type="button" onClick={() => void navigator.clipboard.writeText(password)}>
            Nusxa olish
          </Button>
          <Button type="button" variant="secondary" onClick={onDone}>
            Yopish
          </Button>
        </div>
      ) : (
        <form className="admin-stack" onSubmit={(event) => void submit(event)}>
          <Alert tone="warning">{item.warning}</Alert>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Field label="Sabab *">
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} required />
          </Field>
          <p className="admin-muted">Kamida 10 ta belgi. Sababsiz tasdiqlab bo‘lmaydi.</p>
          <label>
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> Shifokor
            so‘ragan / rozilik bergan
          </label>
          <p className="admin-muted">Admin, vaqt va sabab audit jurnaliga avtomatik yoziladi.</p>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <Button type="button" variant="secondary" onClick={onClose}>
              Bekor qilish
            </Button>
            <Button type="submit">Tasdiqlash va bajarish</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
