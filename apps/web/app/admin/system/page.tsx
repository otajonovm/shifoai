"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Alert, Button } from "@shifoai/ui";
import type { AdminSystemStatus } from "@shifoai/schemas";
import { ApiError } from "@shifoai/api-client";
import { AdminBadge, AdminShell } from "../../../components/admin-shell";
import { AdminSystemSkeleton } from "../../../components/skeletons";
import { useAdminAuth } from "../../../lib/admin-auth";

function formatWhen(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tashkent",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${value("day")}.${value("month")}.${value("year")} ${value("hour")}:${value("minute")}`;
}

export default function AdminSystemPage() {
  const { api, admin } = useAdminAuth();
  const [data, setData] = useState<AdminSystemStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  async function load(): Promise<void> {
    setRefreshing(true);
    try {
      setData(await api.adminSystemStatus());
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Holat yuklanmadi");
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    if (admin) void load();
  }, [admin]);

  return (
    <AdminShell>
      <div className="admin-header">
        <h1>Tizim holati</h1>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <span className="admin-muted">
            Yangilandi: {data ? formatWhen(data.updatedAt) : "—"}
          </span>
          <Button type="button" variant="secondary" loading={refreshing} onClick={() => void load()}>
            <RefreshCw size={16} /> Yangilash
          </Button>
        </div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!data ? (
        <AdminSystemSkeleton />
      ) : (
        <>
      <section className="admin-health">
        <article className="admin-kpi">
          <div className="admin-kpi-top">
            <span>Telegram webhook</span>
            <AdminBadge tone={data?.telegramWebhook.connected ? "success" : "warning"}>
              {data?.telegramWebhook.connected ? "Ulangan" : "Diqqat"}
            </AdminBadge>
          </div>
          <strong>{data ? `${data.telegramWebhook.successPct}% muvaffaqiyatli` : "—"}</strong>
          <small>oxirgi 24 soat</small>
        </article>
        <article className="admin-kpi">
          <div className="admin-kpi-top">
            <span>BullMQ navbatlari</span>
            <AdminBadge tone={(data?.queues.failed ?? 0) > 0 ? "warning" : "success"}>
              {(data?.queues.failed ?? 0) > 0 ? "Diqqat" : "OK"}
            </AdminBadge>
          </div>
          <strong>{data ? `${data.queues.failed} ta xato job` : "—"}</strong>
          <small>kutayotgan: {data?.queues.waiting ?? 0}</small>
        </article>
        <article className="admin-kpi">
          <div className="admin-kpi-top">
            <span>Oxirgi 24 soat xatolari</span>
            <AdminBadge tone={(data?.errors24h.count ?? 0) > 0 ? "danger" : "success"}>
              {(data?.errors24h.count ?? 0) > 0 ? "Xato" : "OK"}
            </AdminBadge>
          </div>
          <strong>{data ? `${data.errors24h.count} ta` : "—"}</strong>
          <small>
            AI xatolari: {data?.aiErrors24h ?? 0} · Instagram poll:{" "}
            {data?.instagramPoll.enabled ? "yoqilgan" : "o‘chirilgan"} ({data?.instagramPoll.connectedClinics ?? 0})
          </small>
        </article>
      </section>
      <section className="admin-card">
        <div style={{ padding: 20 }}>
          <strong>Oxirgi texnik xatolar (Telegram webhook / BullMQ)</strong>
          <p className="admin-muted">
            Faqat texnik ma‘lumot: bemor ismlari, telefonlari va xabar matnlari yozilmaydi.
          </p>
        </div>
        <table className="admin-table">
          <thead>
            <tr>
              <th>Vaqt</th>
              <th>Manba</th>
              <th>Shifokor / kabinet</th>
              <th>Xato</th>
              <th>Holat</th>
              <th>Amal</th>
            </tr>
          </thead>
          <tbody>
            {data && data.recentErrors.length === 0 ? (
              <tr>
                <td colSpan={6} className="admin-muted">
                  Texnik xatolar yo‘q.
                </td>
              </tr>
            ) : null}
            {(data?.recentErrors ?? []).map((row) => (
              <tr key={row.id}>
                <td>{formatWhen(row.createdAt)}</td>
                <td>{row.source}</td>
                <td>{row.clinicName ?? "—"}</td>
                <td>{row.summary}</td>
                <td>
                  <AdminBadge tone={row.status === "retried" ? "neutral" : "warning"}>
                    {row.status === "retried" ? "Qayta urinildi" : "Xato"}
                  </AdminBadge>
                </td>
                <td>
                  {row.retryable && row.queueName && row.jobId ? (
                    <button
                      type="button"
                      className="admin-open"
                      onClick={() =>
                        void api
                          .adminRetryJob({ queueName: row.queueName!, jobId: row.jobId! })
                          .then(() => load())
                      }
                    >
                      Qayta yuborish
                    </button>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="admin-card">
        <div style={{ padding: 20 }}>
          <strong>Oxirgi support audit yozuvlari</strong>
          <p className="admin-muted">Har bir support amali admin, vaqt va sabab bilan saqlanadi.</p>
        </div>
        <table className="admin-table">
          <thead>
            <tr>
              <th>Vaqt</th>
              <th>Admin</th>
              <th>Shifokor / kabinet</th>
              <th>Amal</th>
              <th>Sabab</th>
            </tr>
          </thead>
          <tbody>
            {data && data.recentAudit.length === 0 ? (
              <tr>
                <td colSpan={5} className="admin-muted">
                  Support audit yozuvlari yo‘q.
                </td>
              </tr>
            ) : null}
            {(data?.recentAudit ?? []).map((row) => (
              <tr key={row.id}>
                <td>{formatWhen(row.createdAt)}</td>
                <td>{row.adminName}</td>
                <td>{row.clinicName ?? "—"}</td>
                <td>{row.action}</td>
                <td>{row.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
        </>
      )}
    </AdminShell>
  );
}
