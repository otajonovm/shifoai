"use client";

import { FormEvent, useEffect, useState } from "react";
import { Send } from "lucide-react";
import { ApiError } from "@shifoai/api-client";
import type { TelegramConnection } from "@shifoai/schemas";
import { Alert, Badge, Button, Card, Field, Input, Modal } from "@shifoai/ui";
import { AppShell } from "../../../../components/app-shell";
import { SettingsFormSkeleton } from "../../../../components/skeletons";
import { SettingsBack } from "../../../../components/settings-back";
import { useToast } from "../../../../components/use-toast";
import { useAuth } from "../../../../lib/auth-context";
import { telegramStatusLabel, telegramStatusTone } from "../../../../lib/telegram-status";

function formatWhen(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("uz-UZ");
}

function accountLabel(connection: TelegramConnection): string {
  const account = connection.account;
  if (!account) return "Hali bog'lanmagan";
  if (account.username) return `@${account.username}`;
  if (account.displayName) return account.displayName;
  return account.telegramUserId;
}

export default function TelegramSettingsPage() {
  const { api, loading: authLoading, accessToken } = useAuth();
  const { show, toast } = useToast();
  const [connection, setConnection] = useState<TelegramConnection | null>(null);
  const [manualId, setManualId] = useState("");
  const [manualError, setManualError] = useState("");
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (authLoading || !accessToken) return;
    let cancelled = false;
    void (async () => {
      try {
        const next = await api.getTelegramConnection();
        if (!cancelled) setConnection(next);
      } catch {
        if (!cancelled) show("danger", "Telegram holatini yuklab bo'lmadi.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, accessToken, api, show]);

  async function refresh(): Promise<TelegramConnection> {
    const next = await api.getTelegramConnection();
    setConnection(next);
    return next;
  }

  async function issueCode(): Promise<void> {
    setBusy(true);
    try {
      await api.createTelegramConnectToken();
      await refresh();
      show("success", "1-martalik bog'lash kodi tayyor.");
    } catch (err) {
      show("danger", err instanceof ApiError ? err.message : "Kod olib bo'lmadi.");
    } finally {
      setBusy(false);
    }
  }

  async function copy(value: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      show("success", "Nusxa olindi.");
    } catch {
      show("danger", "Nusxa olib bo'lmadi.");
    }
  }

  async function testConnection(): Promise<void> {
    setBusy(true);
    try {
      const result = await api.testTelegramConnection();
      await refresh();
      if (result.mode === "demo") show("info", result.message);
      else if (result.ok) show("success", result.message);
      else show("danger", result.message);
    } catch (err) {
      show("danger", err instanceof ApiError ? err.message : "Ulanishni tekshirib bo'lmadi.");
    } finally {
      setBusy(false);
    }
  }

  async function linkManual(event: FormEvent): Promise<void> {
    event.preventDefault();
    const businessConnectionId = manualId.trim();
    if (!businessConnectionId) {
      setManualError("business_connection_id kiriting.");
      return;
    }
    setManualError("");
    setBusy(true);
    try {
      const saved = await api.linkTelegramConnection({ businessConnectionId });
      setConnection(saved);
      setManualId("");
      show("success", "Telegram Business qo'lda ulandi.");
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Qo'lda ulab bo'lmadi.";
      setManualError(message);
      show("danger", message);
    } finally {
      setBusy(false);
    }
  }

  async function disconnect(): Promise<void> {
    setBusy(true);
    try {
      const next = await api.disconnectTelegramConnection();
      setConnection(next);
      setConfirmDisconnect(false);
      show("success", "Telegram Business uzildi. AI bu hisobda javob bermaydi.");
    } catch (err) {
      show("danger", err instanceof ApiError ? err.message : "Ulanishni uzib bo'lmadi.");
    } finally {
      setBusy(false);
    }
  }

  const pending = connection?.pendingLink ?? null;
  const startCommand = pending ? `/start connect_${pending.code}` : null;

  return (
    <AppShell title="Telegram Business">
      <div className="shifo-stack shifo-settings-page">
        <SettingsBack />
        {toast}

        {!connection ? (
          <SettingsFormSkeleton rows={4} />
        ) : (
          <>
            <Card>
              <div className="shifo-card-head">
                <h2>
                  <Send size={18} aria-hidden="true" /> Ulanish holati
                </h2>
                <Badge tone={telegramStatusTone(connection.status)}>
                  {telegramStatusLabel(connection.status)}
                </Badge>
              </div>
              <p className="shifo-muted shifo-tg-lead">
                Bemorlar Telegram orqali yozganda, AI shu Business hisobingizdan javob beradi.
              </p>
              <dl className="shifo-tg-meta">
                <div>
                  <dt>Hisob</dt>
                  <dd>{accountLabel(connection)}</dd>
                </div>
                <div>
                  <dt>Ulanish</dt>
                  <dd>{connection.businessConnectionSummary ?? "Yo'q"}</dd>
                </div>
                <div>
                  <dt>Bot</dt>
                  <dd>{connection.botUsername ? `@${connection.botUsername}` : "Noma'lum"}</dd>
                </div>
                <div>
                  <dt>Javob berish</dt>
                  <dd>
                    {connection.canReply === null
                      ? "—"
                      : connection.canReply
                        ? "Ruxsat berilgan"
                        : "To'xtatilgan"}
                  </dd>
                </div>
                <div>
                  <dt>Oxirgi tekshiruv</dt>
                  <dd>{connection.lastSyncedAt ? formatWhen(connection.lastSyncedAt) : "Hali yo'q"}</dd>
                </div>
              </dl>
            </Card>

            {!connection.botConfigured ? (
              <Alert tone="info" title="Bot tokeni sozlanmagan">
                Serverda Telegram bot tokeni hali yo'q. Kod olish mumkin, lekin jonli tekshiruv demo
                rejimida ishlaydi. Administrator TELEGRAM_BOT_TOKEN ni qo'shgach, bot tayyor bo'ladi.
              </Alert>
            ) : null}

            <Card>
              <div className="shifo-card-head">
                <h2>Qanday ulanadi</h2>
              </div>
              <ol className="shifo-tg-steps">
                <li>
                  <span className="shifo-tg-step-index" aria-hidden="true">
                    1
                  </span>
                  <div>
                    <h3>Botni ochish va tasdiqlash</h3>
                    <p className="shifo-muted">
                      1-martalik bog'lash kodi 15 daqiqa amal qiladi. Telegramda botni oching va
                      tasdiqlang.
                    </p>
                    <div className="shifo-tg-actions">
                      <Button type="button" disabled={busy} onClick={() => void issueCode()}>
                        {pending ? "Yangi kod olish" : "Bog'lash kodi olish"}
                      </Button>
                    </div>
                    {pending && startCommand ? (
                      <div className="shifo-tg-code">
                        <code>{pending.code}</code>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => void copy(pending.code)}
                        >
                          Nusxalash
                        </Button>
                        {pending.deepLink ? (
                          <a
                            className="shifo-button shifo-button-secondary"
                            href={pending.deepLink}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Telegramda ochish
                          </a>
                        ) : (
                          <p className="shifo-muted">
                            Bot nomi hali noma'lum. Kodni saqlang yoki botga shu buyruqni yuboring:{" "}
                            <code>{startCommand}</code>
                          </p>
                        )}
                        <p className="shifo-muted">Amal qilish muddati: {formatWhen(pending.expiresAt)}</p>
                      </div>
                    ) : null}
                    {connection.doctorLinked && connection.status !== "connected" ? (
                      <p className="shifo-tg-note">
                        Telegram hisobingiz bog'landi. Endi botni Business chatbotlariga qo'shing.
                      </p>
                    ) : null}
                  </div>
                </li>
                <li>
                  <span className="shifo-tg-step-index" aria-hidden="true">
                    2
                  </span>
                  <div>
                    <h3>Chatbotni qo'shish</h3>
                    <p className="shifo-muted">
                      Telegram → <strong>Sozlamalar → Telegram Business → Chatbotlar</strong>{" "}
                      bo'limida botni qo'shing va javob berishga ruxsat bering.
                      {connection.botUsername ? ` Bot: @${connection.botUsername}.` : ""}
                    </p>
                  </div>
                </li>
                <li>
                  <span className="shifo-tg-step-index" aria-hidden="true">
                    3
                  </span>
                  <div>
                    <h3>Holatni tekshirish</h3>
                    <p className="shifo-muted">
                      Ulanish tasdiqlangach, shu yerdan tekshiring.
                      {connection.webhookUrl ? ` Webhook: ${connection.webhookUrl}` : ` Webhook: ${connection.webhookPath}`}
                    </p>
                    <div className="shifo-tg-actions">
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => void testConnection()}
                      >
                        Ulanishni tekshirish
                      </Button>
                    </div>
                  </div>
                </li>
              </ol>
            </Card>

            <Card>
              <details className="shifo-tg-manual">
                <summary>Qo'lda ulash</summary>
                <form className="shifo-stack" onSubmit={(event) => void linkManual(event)}>
                  <p className="shifo-muted">
                    business_connection_id allaqachon bo'lsa, shu yerga kiriting.
                  </p>
                  <Field label="business_connection_id" error={manualError || undefined}>
                    <Input
                      value={manualId}
                      error={Boolean(manualError)}
                      placeholder="Masalan: AAcs..."
                      autoComplete="off"
                      onChange={(event) => setManualId(event.target.value)}
                    />
                  </Field>
                  <div className="shifo-tg-actions">
                    <Button type="submit" variant="secondary" disabled={busy}>
                      Qo'lda ulash
                    </Button>
                  </div>
                </form>
              </details>
            </Card>

            {connection.status !== "disconnected" ? (
              <Card>
                <div className="shifo-card-head">
                  <h2>Ulanishni uzish</h2>
                </div>
                <p className="shifo-muted">
                  Uzish AI javoblarini to'xtatadi. Bemor xabarlari saqlanadi, lekin bot javob yozmaydi.
                </p>
                <div className="shifo-tg-actions">
                  <Button
                    type="button"
                    variant="danger"
                    disabled={busy}
                    onClick={() => setConfirmDisconnect(true)}
                  >
                    Uzish
                  </Button>
                </div>
              </Card>
            ) : null}
          </>
        )}
      </div>

      <Modal
        open={confirmDisconnect}
        title="Ulanishni uzish"
        onClose={() => setConfirmDisconnect(false)}
      >
        <p>Telegram Business ulanishini uzasizmi? AI bu hisobda bemorlarga javob bermaydi.</p>
        <div className="shifo-modal-actions">
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() => setConfirmDisconnect(false)}
          >
            Bekor qilish
          </Button>
          <Button type="button" variant="danger" disabled={busy} onClick={() => void disconnect()}>
            Uzish
          </Button>
        </div>
      </Modal>
    </AppShell>
  );
}
