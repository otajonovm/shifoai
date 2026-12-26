"use client";

import { useEffect, useState } from "react";
import type { RecallRule, RecallStats, RecallTask, SmartCalendarStats, WaitlistEntry } from "@shifoai/schemas";
import { Card } from "@shifoai/ui";
import { AppShell } from "../../../components/app-shell";
import { useToast } from "../../../components/use-toast";
import { formatUzs } from "../../../lib/format";
import { useAuth } from "../../../lib/auth-context";

export default function RecallPage() {
  const { api, loading: authLoading, accessToken } = useAuth();
  const { show, toast } = useToast();
  const [recallStats, setRecallStats] = useState<RecallStats | null>(null);
  const [smartStats, setSmartStats] = useState<SmartCalendarStats | null>(null);
  const [tasks, setTasks] = useState<RecallTask[]>([]);
  const [waitlist, setWaitlist] = useState<WaitlistEntry[]>([]);
  const [rules, setRules] = useState<RecallRule[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading || !accessToken) return;
    let cancelled = false;
    void (async () => {
      try {
        const [recall, smart, taskData, waitlistData, ruleData] = await Promise.all([
          api.getRecallStats(),
          api.getSmartCalendarStats(),
          api.getRecallTasks(),
          api.getWaitlist(),
          api.getRecallRules(),
        ]);
        if (!cancelled) {
          setRecallStats(recall);
          setSmartStats(smart);
          setTasks(taskData.items);
          setWaitlist(waitlistData.items);
          setRules(ruleData.items);
        }
      } catch {
        if (!cancelled) show("danger", "Recall ma'lumotlarini yuklab bo'lmadi.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, accessToken, api, show]);

  async function setTaskStatus(id: string, status: "approved" | "skipped"): Promise<void> {
    try {
      const updated = await api.updateRecallTask(id, { status });
      setTasks((current) => current.map((task) => task.id === id ? updated : task));
      show("success", status === "approved" ? "Recall tasdiqlandi." : "Recall bekor qilindi.");
    } catch {
      show("danger", "Recall holatini yangilab bo'lmadi.");
    }
  }

  async function previewTask(id: string): Promise<void> {
    try {
      const preview = await api.previewRecallTask(id);
      show("success", preview.message);
    } catch {
      show("danger", "Xabar previewini tayyorlab bo'lmadi.");
    }
  }

  async function generateTasks(): Promise<void> {
    try {
      const result = await api.generateRecallTasks();
      show("success", `${result.created} ta yangi Recall vazifa yaratildi.`);
      setTasks((await api.getRecallTasks()).items);
    } catch {
      show("danger", "Recall vazifalarni yaratib bo'lmadi.");
    }
  }

  async function sendTask(id: string): Promise<void> {
    try {
      const result = await api.sendRecallTask(id);
      show(result.status === "sent" ? "success" : "danger", result.message);
      setTasks((await api.getRecallTasks()).items);
    } catch {
      show("danger", "Xabar yuborilmadi.");
    }
  }

  async function toggleRule(rule: RecallRule): Promise<void> {
    try {
      const updated = await api.updateRecallRule(rule.reason, { enabled: !rule.enabled });
      setRules((current) => current.map((item) => item.reason === rule.reason ? updated : item));
    } catch {
      show("danger", "Recall sozlamasini yangilab bo'lmadi.");
    }
  }

  async function updateRuleField(
    rule: RecallRule,
    field: "delayDays" | "minIntervalDays" | "maxAttempts",
    value: string,
  ): Promise<void> {
    const numeric = Number(value);
    if (!Number.isInteger(numeric) || numeric < 0) return;
    try {
      const updated = await api.updateRecallRule(rule.reason, { [field]: numeric });
      setRules((current) => current.map((item) => item.reason === rule.reason ? updated : item));
      show("success", "Recall qoidasi yangilandi.");
    } catch {
      show("danger", "Recall qoidasini yangilab bo'lmadi.");
    }
  }

  async function setWaitlistStatus(id: string, status: "waiting" | "paused" | "cancelled"): Promise<void> {
    try {
      const updated = await api.updateWaitlistStatus(id, status);
      setWaitlist((current) => current.map((entry) => entry.id === id ? updated : entry));
      show("success", "Kutish holati yangilandi.");
    } catch {
      show("danger", "Kutish holatini yangilab bo'lmadi.");
    }
  }

  return (
    <AppShell title="Recall">
      {toast}
      <div className="shifo-stack">
        <div className="shifo-page-head">
          <h2>Recall & Smart Calendar</h2>
          <p>Bemorlarni qayta faollashtirish va bo'sh vaqtlarni to'ldirish</p>
        </div>

        {loading ? (
          <Card><p>Yuklanmoqda…</p></Card>
        ) : (
          <>
            <div className="shifo-kpi-grid">
              <Card><strong>{recallStats?.callablePatients ?? 0}</strong><span>Qayta chaqirish mumkin</span></Card>
              <Card><strong>{recallStats?.dueToday ?? 0}</strong><span>Bugun yuborilishi kerak</span></Card>
              <Card><strong>{recallStats?.booked ?? 0}</strong><span>Recall orqali qayta bron</span></Card>
              <Card><strong>{formatUzs(recallStats?.realizedRevenueUzs ?? 0)}</strong><span>Recall daromadi</span></Card>
            </div>

            <div className="shifo-kpi-grid">
              <Card><strong>{smartStats?.filledSlots ?? 0}</strong><span>To'ldirilgan slotlar</span></Card>
              <Card><strong>{smartStats?.offersSent ?? 0}</strong><span>Yuborilgan takliflar</span></Card>
              <Card><strong>{Math.round(smartStats?.acceptedPercent ?? 0)}%</strong><span>Tasdiqlash</span></Card>
              <Card><strong>{waitlist.length}</strong><span>Kutilayotgan bemorlar</span></Card>
            </div>

            <section className="shifo-stack">
              <h3>Recall sozlamalari</h3>
              {rules.length === 0 ? (
                <Card><p>Recall qoidalari yo'q.</p></Card>
              ) : rules.map((rule) => (
                <Card key={rule.id}>
                  <div className="shifo-row">
                    <div>
                      <strong>{rule.reason.replaceAll("_", " ")}</strong>
                      <p>{rule.approvalMode} · interval {rule.minIntervalDays} kun · maksimum {rule.maxAttempts} urinish</p>
                    </div>
                    <button type="button" aria-pressed={rule.enabled} onClick={() => void toggleRule(rule)}>
                      {rule.enabled ? "Yoqilgan" : "O'chirilgan"}
                    </button>
                  </div>
                  <div className="shifo-row">
                    <label>
                      Kechikish kun
                      <input
                        type="number"
                        min={0}
                        defaultValue={rule.delayDays}
                        onBlur={(event) => void updateRuleField(rule, "delayDays", event.currentTarget.value)}
                      />
                    </label>
                    <label>
                      Minimal interval
                      <input
                        type="number"
                        min={1}
                        defaultValue={rule.minIntervalDays}
                        onBlur={(event) => void updateRuleField(rule, "minIntervalDays", event.currentTarget.value)}
                      />
                    </label>
                    <label>
                      Maksimum urinish
                      <input
                        type="number"
                        min={1}
                        defaultValue={rule.maxAttempts}
                        onBlur={(event) => void updateRuleField(rule, "maxAttempts", event.currentTarget.value)}
                      />
                    </label>
                  </div>
                </Card>
              ))}
            </section>

            <section className="shifo-stack">
              <h3>Recall vazifalari</h3>
              <button type="button" onClick={() => void generateTasks()}>Bemorlarni qayta aniqlash</button>
              {tasks.length === 0 ? (
                <Card><p>Recall vazifalari yo'q.</p></Card>
              ) : tasks.map((task) => (
                <Card key={task.id}>
                  <div className="shifo-row">
                    <div>
                      <strong>{task.patientName ?? "Bemor"}</strong>
                      <p>{task.reason.replaceAll("_", " ")}</p>
                    </div>
                    <span>{task.status}</span>
                  </div>
                  <div className="shifo-row">
                    <button type="button" onClick={() => void previewTask(task.id)}>Preview</button>
                    {task.status === "approved" || task.status === "pending" ? (
                      <button type="button" onClick={() => void sendTask(task.id)}>Yuborish</button>
                    ) : null}
                    {task.status === "pending" || task.status === "awaiting_approval" ? (
                      <>
                        <button type="button" onClick={() => void setTaskStatus(task.id, "approved")}>Tasdiqlash</button>
                        <button type="button" onClick={() => void setTaskStatus(task.id, "skipped")}>Bekor qilish</button>
                      </>
                    ) : null}
                  </div>
                </Card>
              ))}
            </section>

            <section className="shifo-stack">
              <h3>Smart Calendar kutish ro'yxati</h3>
              {waitlist.length === 0 ? (
                <Card><p>Kutish ro'yxati bo'sh.</p></Card>
              ) : waitlist.map((entry) => (
                <Card key={entry.id}>
                  <div className="shifo-row">
                    <div>
                      <strong>{entry.patientName ?? "Bemor"}</strong>
                      <p>{entry.durationMinutes} daqiqa · ustuvorlik {entry.priority}</p>
                    </div>
                    <span>{entry.status}</span>
                  </div>
                  {entry.status !== "cancelled" ? (
                    <div className="shifo-row">
                      <button type="button" onClick={() => void setWaitlistStatus(entry.id, entry.status === "paused" ? "waiting" : "paused")}>
                        {entry.status === "paused" ? "Qayta yoqish" : "Pauza"}
                      </button>
                      <button type="button" onClick={() => void setWaitlistStatus(entry.id, "cancelled")}>Bekor qilish</button>
                    </div>
                  ) : null}
                </Card>
              ))}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
