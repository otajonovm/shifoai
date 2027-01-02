"use client";

import { FormEvent, useEffect, useState } from "react";
import { Bell, Bot } from "lucide-react";
import { ApiError } from "@shifoai/api-client";
import type { AiUsageSummary, DoctorBotStatus, NotificationSettings } from "@shifoai/schemas";
import { Button, Card, Field, Input, Switch } from "@shifoai/ui";
import { AppShell } from "../../../../components/app-shell";
import { SettingsFormSkeleton } from "../../../../components/skeletons";
import { SettingsBack } from "../../../../components/settings-back";
import { useToast } from "../../../../components/use-toast";
import { useAuth } from "../../../../lib/auth-context";

function formatUsd(value: number): string {
  return new Intl.NumberFormat("uz-UZ", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  }).format(value);
}

function statusLabel(status: string): string {
  if (status === "SENT") return "Yuborildi";
  if (status === "QUEUED") return "Navbatda";
  if (status === "FAILED") return "Xato";
  return "O'tkazib yuborildi";
}

export default function NotificationSettingsPage() {
  const { api, loading: authLoading, accessToken } = useAuth();
  const { show, toast } = useToast();
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [usage, setUsage] = useState<AiUsageSummary | null>(null);
  const [doctorBot, setDoctorBot] = useState<DoctorBotStatus | null>(null);
  const [busy, setBusy] = useState(false);

  async function reload(): Promise<void> {
    const [nextSettings, nextUsage, nextBot] = await Promise.all([
      api.getNotificationSettings(),
      api.getAiUsage(),
      api.getDoctorBotStatus(),
    ]);
    setSettings(nextSettings);
    setUsage(nextUsage);
    setDoctorBot(nextBot);
  }

  useEffect(() => {
    if (authLoading || !accessToken) return;
    let cancelled = false;
    void (async () => {
      try {
        await reload();
      } catch {
        if (!cancelled) show("danger", "Bildirishnoma sozlamalarini yuklab bo'lmadi.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, accessToken, api, show]);

  async function saveSettings(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!settings) return;
    setBusy(true);
    try {
      const saved = await api.updateNotificationSettings({
        doctorTelegramChatId: settings.doctorTelegramChatId?.trim()
          ? settings.doctorTelegramChatId.trim()
          : null,
        notifyOnBooking: settings.notifyOnBooking,
        notifyOnHandoff: settings.notifyOnHandoff,
        notifyOnEmergency: settings.notifyOnEmergency,
        notifyMorningDigest: settings.notifyMorningDigest,
        notifyEveningDigest: settings.notifyEveningDigest,
        morningDigestTime: settings.morningDigestTime,
        eveningDigestTime: settings.eveningDigestTime,
        aiEnabled: settings.aiEnabled,
        dailyAiRunLimit: settings.dailyAiRunLimit,
      });
      setSettings(saved);
      show("success", "Bildirishnoma sozlamalari saqlandi.");
      const nextUsage = await api.getAiUsage();
      setUsage(nextUsage);
    } catch (err) {
      show(
        "danger",
        err instanceof ApiError ? err.message : "Sozlamalarni saqlab bo'lmadi.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function connectDoctorBot(): Promise<void> {
    setBusy(true);
    try {
      const link = await api.createDoctorBotLinkToken();
      window.open(link.deepLink, "_blank", "noopener,noreferrer");
      show("info", "Telegram ochildi. Botda Start ni bosing.");
    } catch (err) {
      show("danger", err instanceof ApiError ? err.message : "Ulash havolasini olib bo'lmadi.");
    } finally {
      setBusy(false);
    }
  }

  async function unlinkDoctorBot(): Promise<void> {
    setBusy(true);
    try {
      await api.unlinkDoctorBot();
      setDoctorBot(await api.getDoctorBotStatus());
      show("success", "Shifokor boti uzildi.");
    } catch (err) {
      show("danger", err instanceof ApiError ? err.message : "Botni uzib bo'lmadi.");
    } finally {
      setBusy(false);
    }
  }

  async function sendDoctorBotTest(): Promise<void> {
    setBusy(true);
    try {
      const result = await api.testDoctorBot();
      if (result.status === "sent") show("success", result.message);
      else if (result.status === "skipped") show("info", result.message);
      else show("danger", result.message);
    } catch (err) {
      show("danger", err instanceof ApiError ? err.message : "Test xabar yuborilmadi.");
    } finally {
      setBusy(false);
    }
  }

  async function sendTest(): Promise<void> {
    setBusy(true);
    try {
      const result = await api.testNotificationSettings();
      if (result.status === "sent") show("success", result.message);
      else if (result.status === "skipped") show("info", result.message);
      else show("danger", result.message);
      const nextUsage = await api.getAiUsage();
      setUsage(nextUsage);
    } catch (err) {
      show("danger", err instanceof ApiError ? err.message : "Test xabar yuborilmadi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell title="Bildirishnomalar va AI">
      <div className="shifo-stack shifo-settings-page">
        <SettingsBack />
        {toast}

        <Card>
          <div className="shifo-card-head">
            <h2>
              <Bell size={18} aria-hidden="true" /> Shifokor Telegram boti
            </h2>
            {doctorBot ? (
              <span className={`shifo-badge ${doctorBot.linked ? "shifo-badge-success" : "shifo-badge-neutral"}`}>
                {doctorBot.linked ? "Ulangan" : doctorBot.configured ? "Ulanmagan" : "Sozlanmagan"}
              </span>
            ) : null}
          </div>
          {doctorBot ? (
            <div className="shifo-stack">
              <p className="shifo-muted">
                {doctorBot.botUsername
                  ? `@${doctorBot.botUsername}`
                  : "Bot username hali aniqlanmagan."}{" "}
                Mini-ilova Telegram ichida cookie ishlatmaydi.
              </p>
              <div className="shifo-modal-actions">
                <Button type="button" disabled={busy || !doctorBot.configured} onClick={() => void connectDoctorBot()}>
                  Telegram botni ulash
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy || !doctorBot.linked}
                  onClick={() => void sendDoctorBotTest()}
                >
                  Test xabar yuborish
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy || !doctorBot.linked}
                  onClick={() => void unlinkDoctorBot()}
                >
                  Uzish
                </Button>
              </div>
            </div>
          ) : (
            <SettingsFormSkeleton rows={3} />
          )}
        </Card>

        <Card>
          <div className="shifo-card-head">
            <h2>
              <Bell size={18} aria-hidden="true" /> Bildirishnomalar
            </h2>
          </div>
          {settings ? (
            <form className="shifo-stack" onSubmit={(event) => void saveSettings(event)}>
              <Field label="Doctor Telegram Chat ID">
                <Input
                  value={settings.doctorTelegramChatId ?? ""}
                  placeholder="Masalan: 123456789"
                  onChange={(event) =>
                    setSettings({
                      ...settings,
                      doctorTelegramChatId: event.target.value || null,
                    })
                  }
                />
              </Field>

              <div className="shifo-settings-toggles">
                <Switch
                  label="Yangi qabul"
                  checked={settings.notifyOnBooking}
                  onChange={(next) => setSettings({ ...settings, notifyOnBooking: next })}
                />
                <Switch
                  label="Shifokorga uzatish"
                  checked={settings.notifyOnHandoff}
                  onChange={(next) => setSettings({ ...settings, notifyOnHandoff: next })}
                />
                <Switch
                  label="103 shoshilinch holat"
                  checked={settings.notifyOnEmergency}
                  onChange={(next) => setSettings({ ...settings, notifyOnEmergency: next })}
                />
                <Switch
                  label="Ertalabki jadval (08:30)"
                  checked={settings.notifyMorningDigest}
                  onChange={(next) => setSettings({ ...settings, notifyMorningDigest: next })}
                />
                <Switch
                  label="Kechqurungi hisobot (20:30)"
                  checked={settings.notifyEveningDigest}
                  onChange={(next) => setSettings({ ...settings, notifyEveningDigest: next })}
                />
                <Switch
                  label="AI yoqilgan"
                  checked={settings.aiEnabled}
                  onChange={(next) => setSettings({ ...settings, aiEnabled: next })}
                />
              </div>

              <Field label="Kunlik AI so'rovlar limiti">
                <Input
                  type="number"
                  min={0}
                  value={String(settings.dailyAiRunLimit)}
                  onChange={(event) =>
                    setSettings({
                      ...settings,
                      dailyAiRunLimit: Math.max(0, Number(event.target.value) || 0),
                    })
                  }
                />
              </Field>

              <div className="shifo-modal-actions">
                <Button type="button" variant="secondary" disabled={busy} onClick={() => void sendTest()}>
                  Test xabar yuborish
                </Button>
                <Button type="submit" loading={busy}>
                  Saqlash
                </Button>
              </div>
            </form>
          ) : (
            <SettingsFormSkeleton rows={3} />
          )}
        </Card>

        <Card>
          <div className="shifo-card-head">
            <h2>
              <Bot size={18} aria-hidden="true" /> AI foydalanish
            </h2>
          </div>
          {usage ? (
            <div className="shifo-ai-usage-grid">
              <div>
                <span className="shifo-muted">Bugungi so&apos;rovlar</span>
                <strong>
                  {usage.todayRuns} / {usage.dailyAiRunLimit}
                </strong>
              </div>
              <div>
                <span className="shifo-muted">Bugungi tokenlar</span>
                <strong>{usage.todayTokens.toLocaleString("uz-UZ")}</strong>
              </div>
              <div>
                <span className="shifo-muted">Bugungi taxminiy xarajat</span>
                <strong>{formatUsd(usage.todayEstimatedUsd)}</strong>
              </div>
              <div>
                <span className="shifo-muted">30 kunlik so&apos;rovlar</span>
                <strong>{usage.last30DaysRuns}</strong>
              </div>
              <div>
                <span className="shifo-muted">30 kunlik tokenlar</span>
                <strong>{usage.last30DaysTokens.toLocaleString("uz-UZ")}</strong>
              </div>
              <div>
                <span className="shifo-muted">30 kunlik taxminiy xarajat</span>
                <strong>{formatUsd(usage.last30DaysEstimatedUsd)}</strong>
              </div>
            </div>
          ) : (
            <SettingsFormSkeleton rows={3} />
          )}
        </Card>

        <Card>
          <div className="shifo-card-head">
            <h2>So&apos;nggi yetkazib berishlar</h2>
          </div>
          {!usage || usage.recentDeliveries.length === 0 ? (
            <p className="shifo-muted">Hozircha yozuv yo&apos;q.</p>
          ) : (
            <ul className="shifo-delivery-list">
              {usage.recentDeliveries.map((item) => (
                <li key={item.id}>
                  <div className="shifo-delivery-row">
                    <strong>{item.payloadSummary}</strong>
                    <span>{statusLabel(item.status)}</span>
                  </div>
                  <p className="shifo-muted">
                    {item.eventType} · {new Date(item.createdAt).toLocaleString("uz-UZ")}
                    {item.lastError ? ` · ${item.lastError}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
