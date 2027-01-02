"use client";

import { useEffect, useState } from "react";
import { KeyRound } from "lucide-react";
import { ApiError } from "@shifoai/api-client";
import type { AuthMethodsResponse } from "@shifoai/schemas";
import { Alert, Button, Card } from "@shifoai/ui";
import { AppShell } from "../../../../components/app-shell";
import { SettingsBack } from "../../../../components/settings-back";
import { useToast } from "../../../../components/use-toast";
import { useAuth } from "../../../../lib/auth-context";

export default function SecuritySettingsPage() {
  const { api, loading: authLoading, accessToken } = useAuth();
  const { show, toast } = useToast();
  const [methods, setMethods] = useState<AuthMethodsResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reload(): Promise<void> {
    const next = await api.getAuthMethods();
    setMethods(next);
  }

  useEffect(() => {
    if (authLoading || !accessToken) return;
    let cancelled = false;
    void (async () => {
      try {
        const next = await api.getAuthMethods();
        if (!cancelled) setMethods(next);
      } catch {
        if (!cancelled) setError("Kirish usullarini yuklab bo‘lmadi.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, accessToken, api]);

  async function linkGoogle(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const started = await api.startGoogleLink();
      window.location.assign(started.url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Google ulanmadi.");
      setBusy(false);
    }
  }

  async function unlinkGoogle(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await api.unlinkGoogle();
      await reload();
      show("success", "Google uzildi.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Google uzilmadi.");
    } finally {
      setBusy(false);
    }
  }

  async function linkTelegram(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const link = await api.createDoctorBotLinkToken();
      window.open(link.deepLink, "_blank", "noopener,noreferrer");
      show("info", "Telegram ochildi. Botda Start ni bosing.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Telegram ulanmadi.");
    } finally {
      setBusy(false);
    }
  }

  async function unlinkTelegram(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await api.unlinkTelegramLogin();
      await reload();
      show("success", "Telegram uzildi.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Telegram uzilmadi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell title="Xavfsizlik">
      <div className="shifo-stack shifo-settings-page">
        <SettingsBack />
        {toast}
        <Card>
          <div className="shifo-card-head">
            <h2>
              <KeyRound size={18} aria-hidden="true" /> Kirish usullari
            </h2>
          </div>
          <p className="shifo-muted">
            Google va Telegram faqat mavjud ShifoAI akkauntiga ulanadi. Yangi hisob yaratilmaydi.
          </p>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          {!methods ? (
            <p className="shifo-muted">Yuklanmoqda…</p>
          ) : (
            <ul className="shifo-security-methods">
              <li>
                <div>
                  <strong>Parol</strong>
                  <p className="shifo-muted">{methods.password ? "Ulangan" : "O‘rnatilmagan"}</p>
                </div>
              </li>
              <li>
                <div>
                  <strong>Google</strong>
                  <p className="shifo-muted">
                    {methods.google.linked
                      ? "Ulangan"
                      : methods.google.available
                        ? "Ulanmagan"
                        : "Sozlanmagan"}
                  </p>
                </div>
                {methods.google.linked ? (
                  <Button type="button" variant="secondary" disabled={busy} onClick={() => void unlinkGoogle()}>
                    Uzish
                  </Button>
                ) : (
                  <Button
                    type="button"
                    disabled={busy || !methods.google.available}
                    onClick={() => void linkGoogle()}
                  >
                    Ulash
                  </Button>
                )}
              </li>
              <li>
                <div>
                  <strong>Telegram</strong>
                  <p className="shifo-muted">
                    {methods.telegram.linked
                      ? "Ulangan"
                      : methods.telegram.available
                        ? "Ulanmagan"
                        : "Sozlanmagan"}
                  </p>
                </div>
                {methods.telegram.linked ? (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void unlinkTelegram()}
                  >
                    Uzish
                  </Button>
                ) : (
                  <Button
                    type="button"
                    disabled={busy || !methods.telegram.available}
                    onClick={() => void linkTelegram()}
                  >
                    Ulash
                  </Button>
                )}
              </li>
            </ul>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
