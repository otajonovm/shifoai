"use client";

import { useEffect, useState } from "react";
import type { RecallPreferenceRow, RecallRule, RecallStats, RecallTask, SmartCalendarStats, WaitlistEntry } from "@shifoai/schemas";
import { Button, Card, Field, Input } from "@shifoai/ui";
import { AppShell } from "../../../components/app-shell";
import { TodaySkeleton } from "../../../components/skeletons";
import { FeatureGate } from "../../../components/feature-gate";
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
  const [preferences, setPreferences] = useState<RecallPreferenceRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading || !accessToken) return;
    let cancelled = false;
    void (async () => {
      try {
        const [recall, smart, taskData, waitlistData, ruleData, preferenceData] = await Promise.all([
          api.getRecallStats(),
          api.getSmartCalendarStats(),
          api.getRecallTasks(),
          api.getWaitlist(),
          api.getRecallRules(),
          api.getRecallPreferences(),
        ]);
        if (!cancelled) {
          setRecallStats(recall);
          setSmartStats(smart);
          setTasks(taskData.items);
          setWaitlist(waitlistData.items);
          setRules(ruleData.items);
          setPreferences(preferenceData.items);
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

  async function setConsent(
    row: RecallPreferenceRow,
    field: "consentRecall" | "consentSmartFill",
  ): Promise<void> {
    try {
      const updated = await api.updateRecallPreferences(row.patientId, {
        allowedChannels: row.allowedChannels.length ? row.allowedChannels : ["telegram"],
        consentRecall: field === "consentRecall" ? !row.consentRecall : row.consentRecall,
        consentSmartFill: field === "consentSmartFill" ? !row.consentSmartFill : row.consentSmartFill,
      });
      setPreferences((current) => current.map((item) => item.patientId === row.patientId
        ? { ...item, ...updated }
        : item));
      show("success", "Bemor roziligi yangilandi.");
    } catch {
      show("danger", "Rozilikni saqlab bo'lmadi.");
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
      <FeatureGate feature="recall">
      {toast}
      <div className="shifo-stack">
        <div className="shifo-page-head">
          <h2>Recall & Smart Calendar</h2>
          <p>Bemorlarni qayta faollashtirish va bo'sh vaqtlarni to'ldirish</p>
        </div>

        {loading ? (
          <TodaySkeleton />
        ) : (
          <>
            <section className="shifo-kpis" aria-label="Recall ko'rsatkichlari">
              <Card className="shifo-kpi">
                <span className="shifo-kpi-label">Qayta chaqirish mumkin</span>
                <strong>{recallStats?.callablePatients ?? 0}</strong>
              </Card>
              <Card className="shifo-kpi">
                <span className="shifo-kpi-label">Bugun yuborilishi kerak</span>
                <strong>{recallStats?.dueToday ?? 0}</strong>
              </Card>
              <Card className="shifo-kpi">
                <span className="shifo-kpi-label">Recall orqali qayta bron</span>
                <strong>{recallStats?.booked ?? 0}</strong>
              </Card>
              <Card className="shifo-kpi">
                <span className="shifo-kpi-label">Recall daromadi</span>
                <strong>{formatUzs(recallStats?.realizedRevenueUzs ?? 0)}</strong>
              </Card>
            </section>

            <section className="shifo-kpis" aria-label="Smart Calendar ko'rsatkichlari">
              <Card className="shifo-kpi">
                <span className="shifo-kpi-label">To'ldirilgan slotlar</span>
                <strong>{smartStats?.filledSlots ?? 0}</strong>
              </Card>
              <Card className="shifo-kpi">
                <span className="shifo-kpi-label">Yuborilgan takliflar</span>
                <strong>{smartStats?.offersSent ?? 0}</strong>
              </Card>
              <Card className="shifo-kpi">
                <span className="shifo-kpi-label">Tasdiqlash</span>
                <strong>{Math.round(smartStats?.acceptedPercent ?? 0)}%</strong>
              </Card>
              <Card className="shifo-kpi">
                <span className="shifo-kpi-label">Kutilayotgan bemorlar</span>
                <strong>{waitlist.length}</strong>
              </Card>
            </section>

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
                    <Button type="button" variant={rule.enabled ? "primary" : "secondary"} onClick={() => void toggleRule(rule)}>
                      {rule.enabled ? "Yoqilgan" : "O'chirilgan"}
                    </Button>
                  </div>
                  <div className="shifo-row">
                    <Field label="Kechikish kun">
                      <Input
                        type="number"
                        min={0}
                        defaultValue={rule.delayDays}
                        onBlur={(event) => void updateRuleField(rule, "delayDays", event.currentTarget.value)}
                      />
                    </Field>
                    <Field label="Minimal interval">
                      <Input
                        type="number"
                        min={1}
                        defaultValue={rule.minIntervalDays}
                        onBlur={(event) => void updateRuleField(rule, "minIntervalDays", event.currentTarget.value)}
                      />
                    </Field>
                    <Field label="Maksimum urinish">
                      <Input
                        type="number"
                        min={1}
                        defaultValue={rule.maxAttempts}
                        onBlur={(event) => void updateRuleField(rule, "maxAttempts", event.currentTarget.value)}
                      />
                    </Field>
                  </div>
                </Card>
              ))}
            </section>

            <section className="shifo-stack">
              <h3>Bemor roziligi</h3>
              {preferences.length === 0 ? (
                <Card><p>Bemorlar yo'q.</p></Card>
              ) : preferences.map((row) => (
                <Card key={row.patientId}>
                  <div className="shifo-row">
                    <strong>{row.patientName}</strong>
                    <div className="shifo-row">
                      <Button type="button" variant={row.consentRecall ? "primary" : "secondary"} onClick={() => void setConsent(row, "consentRecall")}>
                        Recall: {row.consentRecall ? "rozilik bor" : "rozilik yo'q"}
                      </Button>
                      <Button type="button" variant={row.consentSmartFill ? "primary" : "secondary"} onClick={() => void setConsent(row, "consentSmartFill")}>
                        Smart Calendar: {row.consentSmartFill ? "rozilik bor" : "rozilik yo'q"}
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
            </section>

            <section className="shifo-stack">
              <h3>Recall vazifalari</h3>
              <Button type="button" onClick={() => void generateTasks()}>Bemorlarni qayta aniqlash</Button>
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
                    <Button type="button" variant="secondary" onClick={() => void previewTask(task.id)}>Preview</Button>
                    {task.status === "approved" || task.status === "failed" ? (
                      <Button type="button" onClick={() => void sendTask(task.id)}>Yuborish</Button>
                    ) : null}
                    {task.status === "pending" || task.status === "awaiting_approval" ? (
                      <>
                        <Button type="button" onClick={() => void setTaskStatus(task.id, "approved")}>Tasdiqlash</Button>
                        <Button type="button" variant="secondary" onClick={() => void setTaskStatus(task.id, "skipped")}>Bekor qilish</Button>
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
                      <Button type="button" variant="secondary" onClick={() => void setWaitlistStatus(entry.id, entry.status === "paused" ? "waiting" : "paused")}>
                        {entry.status === "paused" ? "Qayta yoqish" : "Pauza"}
                      </Button>
                      <Button type="button" variant="secondary" onClick={() => void setWaitlistStatus(entry.id, "cancelled")}>Bekor qilish</Button>
                    </div>
                  ) : null}
                </Card>
              ))}
            </section>
          </>
        )}
      </div>
      </FeatureGate>
    </AppShell>
  );
}
