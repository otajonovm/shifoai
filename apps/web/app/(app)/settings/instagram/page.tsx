"use client";

import { useEffect, useState } from "react";
import { Camera } from "lucide-react";
import { ApiError } from "@shifoai/api-client";
import type { InstagramConnection, InstagramConnectionTest } from "@shifoai/schemas";
import { Alert, Badge, Button, Card, Modal, Switch } from "@shifoai/ui";
import { AppShell } from "../../../../components/app-shell";
import { SettingsFormSkeleton } from "../../../../components/skeletons";
import { FeatureGate } from "../../../../components/feature-gate";
import { SettingsBack } from "../../../../components/settings-back";
import { useToast } from "../../../../components/use-toast";
import { useAuth } from "../../../../lib/auth-context";
import {
  formatTashkentDateTime,
  instagramConnectSuccessMessage,
  instagramOAuthErrorMessage,
  instagramStatusLabel,
  instagramStatusTone,
  instagramTestDiagnosticLines,
  instagramWebhookLabel,
  instagramWebhookTestMessage,
  instagramWebhookTone,
} from "../../../../lib/instagram-status";

function InstagramTestDiagnostics({ result }: { result: InstagramConnectionTest }) {
  const [tokenLine, conversationsLine, accountLine] = instagramTestDiagnosticLines(result);
  return (
    <div className="shifo-stack" style={{ marginTop: 12 }}>
      <p className="shifo-muted">
        Tekshiruv natijasi: {instagramWebhookTestMessage(result.webhookSubscribed)}
      </p>
      <dl className="shifo-tg-meta">
        <div>
          <dt>Token diagnostikasi</dt>
          <dd>{tokenLine}</dd>
        </div>
        <div>
          <dt>Conversations API</dt>
          <dd>{conversationsLine}</dd>
        </div>
        <div>
          <dt>Hisob turi</dt>
          <dd>{accountLine}</dd>
        </div>
      </dl>
    </div>
  );
}

export default function InstagramSettingsPage() {
  const { api, loading: authLoading, accessToken } = useAuth();
  const { show, toast } = useToast();
  const [connection, setConnection] = useState<InstagramConnection | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [bannerTone, setBannerTone] = useState<"success" | "danger" | "warning">("danger");
  const [testResult, setTestResult] = useState<InstagramConnectionTest | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("connected") === "1") {
      setBannerTone("success");
      setBanner(instagramConnectSuccessMessage());
    } else {
      const message = instagramOAuthErrorMessage(params.get("error"));
      if (message) {
        setBannerTone("danger");
        setBanner(message);
      }
    }
  }, []);

  useEffect(() => {
    if (authLoading || !accessToken) return;
    let cancelled = false;
    void (async () => {
      try {
        const next = await api.getInstagramConnection();
        if (!cancelled) setConnection(next);
      } catch {
        if (!cancelled) show("danger", "Instagram holatini yuklab bo'lmadi.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, accessToken, api, show]);

  async function refresh(): Promise<InstagramConnection> {
    const next = await api.getInstagramConnection();
    setConnection(next);
    return next;
  }

  async function copy(value: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      show("success", "Nusxa olindi.");
    } catch {
      show("danger", "Nusxa olib bo'lmadi.");
    }
  }

  async function connect(): Promise<void> {
    setBusy(true);
    try {
      const result = await api.getInstagramConnectUrl();
      window.location.assign(result.url);
    } catch (err) {
      show("danger", err instanceof ApiError ? err.message : "Ulanish havolasini olib bo'lmadi.");
      setBusy(false);
    }
  }

  async function toggle(next: boolean): Promise<void> {
    setBusy(true);
    try {
      const saved = await api.toggleInstagramConnection({ isEnabled: next });
      setConnection(saved);
      show("success", next ? "Instagram AI javoblari yoqildi." : "Instagram AI javoblari o'chirildi.");
    } catch (err) {
      show("danger", err instanceof ApiError ? err.message : "Holatni o'zgartirib bo'lmadi.");
    } finally {
      setBusy(false);
    }
  }

  async function testConnection(): Promise<void> {
    setBusy(true);
    try {
      const result = await api.testInstagramConnection();
      setTestResult(result);
      await refresh();
      if (result.subscriptionError) {
        setBannerTone("warning");
        setBanner(result.subscriptionError);
      } else if (result.ok && result.webhookSubscribed) {
        setBannerTone("success");
        setBanner(`${result.message} ${instagramWebhookTestMessage(true)}`);
      } else if (result.ok) {
        setBannerTone("warning");
        setBanner(`${result.message} ${instagramWebhookTestMessage(false)}`);
      }
      if (result.ok) show("success", result.message);
      else show("danger", result.message);
    } catch (err) {
      show("danger", err instanceof ApiError ? err.message : "Ulanishni tekshirib bo'lmadi.");
    } finally {
      setBusy(false);
    }
  }

  async function disconnect(): Promise<void> {
    setBusy(true);
    try {
      const next = await api.disconnectInstagramConnection();
      setConnection(next);
      setConfirmDisconnect(false);
      show("success", "Instagram uzildi. AI bu hisobda javob bermaydi.");
    } catch (err) {
      show("danger", err instanceof ApiError ? err.message : "Ulanishni uzib bo'lmadi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell title="Instagram">
      <FeatureGate feature="instagram_channel">
      <div className="shifo-stack shifo-settings-page">
        <SettingsBack />
        {toast}
        {banner ? (
          <Alert tone={bannerTone} title="Instagram">
            {banner}
          </Alert>
        ) : null}

        {!connection ? (
          <SettingsFormSkeleton rows={4} />
        ) : (
          <>
            <Card>
              <div className="shifo-card-head">
                <h2>
                  <Camera size={18} aria-hidden="true" /> Ulanish holati
                </h2>
                <Badge tone={instagramStatusTone(connection)}>{instagramStatusLabel(connection)}</Badge>
              </div>
              <p className="shifo-muted shifo-tg-lead">
                Bemor Instagram Directga yozsa, AI shu professional hisobingizdan javob beradi.
              </p>
              <dl className="shifo-tg-meta">
                <div>
                  <dt>Hisob</dt>
                  <dd>{connection.username ? `@${connection.username}` : "Hali bog'lanmagan"}</dd>
                </div>
                <div>
                  <dt>Token muddati</dt>
                  <dd>
                    {connection.tokenExpiresAt
                      ? formatTashkentDateTime(connection.tokenExpiresAt)
                      : connection.connected
                        ? "Muddatsiz"
                        : "—"}
                  </dd>
                </div>
                <div>
                  <dt>Oxirgi webhook</dt>
                  <dd>{formatTashkentDateTime(connection.lastWebhookAt)}</dd>
                </div>
                <div>
                  <dt>Webhook obunasi</dt>
                  <dd>
                    <Badge
                      tone={instagramWebhookTone(
                        testResult?.webhookSubscribed ?? connection.webhookSubscribed,
                      )}
                    >
                      {instagramWebhookLabel(
                        testResult?.webhookSubscribed ?? connection.webhookSubscribed,
                      )}
                    </Badge>
                  </dd>
                </div>
              </dl>
              {testResult ? (
                <InstagramTestDiagnostics result={testResult} />
              ) : null}
              {connection.connected || connection.status === "error" ? (
                <div className="shifo-tg-actions" style={{ marginTop: 12 }}>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void testConnection()}
                  >
                    Ulanishni tekshirish
                  </Button>
                </div>
              ) : null}
            </Card>

            {!connection.configured ? (
              <Alert tone="info" title="Instagram hali yoqilmagan">
                Ulanish tugmasi administrator sozlamalarni qo&apos;shgach ochiladi.
              </Alert>
            ) : null}

            <Card>
              <div className="shifo-card-head">
                <h2>Instagram orqali ulash</h2>
              </div>
              <p className="shifo-muted">
                Tugmani bosing — Instagram professional hisobingiz bilan to&apos;g&apos;ridan-to&apos;g&apos;ri
                kirasiz. Facebook sahifasi kerak emas. Oynada Instagram orqali kiring va xabarlarga
                ruxsat bering.
              </p>
              <div className="shifo-tg-actions">
                <Button
                  type="button"
                  disabled={busy || !connection.configured}
                  onClick={() => void connect()}
                >
                  Instagram orqali ulash
                </Button>
              </div>
              {!connection.configured ? (
                <p className="shifo-muted">Sozlamalar tayyor bo&apos;lguncha ulanish oynasi ochilmaydi.</p>
              ) : null}
            </Card>

            {connection.connected ? (
              <Card>
                <div className="shifo-card-head">
                  <h2>AI javoblari</h2>
                </div>
                <Switch
                  checked={connection.isEnabled}
                  onChange={(next) => void toggle(next)}
                  label="Instagram Direct uchun AI avtomatik javob"
                />
              </Card>
            ) : null}

            <Card>
              <div className="shifo-card-head">
                <h2>Meta sozlamalari</h2>
              </div>
              <p className="shifo-muted">Administrator uchun Meta ilova manzillari.</p>
              <div className="shifo-tg-code">
                <code>{connection.webhookUrl ?? "/webhooks/instagram"}</code>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!connection.webhookUrl}
                  onClick={() => connection.webhookUrl && void copy(connection.webhookUrl)}
                >
                  Webhook URL nusxalash
                </Button>
              </div>
              <div className="shifo-tg-code">
                <code>{connection.redirectUri}</code>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void copy(connection.redirectUri)}
                >
                  Redirect URI nusxalash
                </Button>
              </div>
            </Card>

            {connection.connected || connection.status === "error" ? (
              <Card>
                <div className="shifo-card-head">
                  <h2>Ulanishni uzish</h2>
                </div>
                <p className="shifo-muted">
                  Uzish AI javoblarini to&apos;xtatadi. Bemor xabarlari saqlanadi.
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

      <Modal open={confirmDisconnect} title="Ulanishni uzish" onClose={() => setConfirmDisconnect(false)}>
        <p>Instagram ulanishini uzasizmi? AI bu hisobda bemorlarga javob bermaydi.</p>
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
      </FeatureGate>
    </AppShell>
  );
}
