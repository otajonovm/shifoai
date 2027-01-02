"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { Alert, Button, Field, Input, PageLoader, Spinner } from "@shifoai/ui";
import { ApiError } from "@shifoai/api-client";
import {
  AUTH_NOT_CONNECTED_MESSAGE,
  FEATURE_DISABLED_MESSAGE,
  type AuthProvidersResponse,
} from "@shifoai/schemas";
import { BrandLogo } from "../../components/brand-logo";
import { useAuth } from "../../lib/auth-context";
import { createWebApiClient } from "../../lib/api";

type TelegramWidgetUser = {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: number;
  hash: string;
};

declare global {
  interface Window {
    onShifoTelegramAuth?: (user: TelegramWidgetUser) => void;
  }
}

function loginErrorMessage(code: string | null): string | null {
  if (!code) return null;
  if (code === "not_connected") return AUTH_NOT_CONNECTED_MESSAGE;
  if (code === "feature_disabled") return FEATURE_DISABLED_MESSAGE;
  return "Kirish amalga oshmadi. Qayta urinib ko‘ring.";
}

export default function LoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login, applySession, user, loading, telegram } = useAuth();
  const [identifier, setIdentifier] = useState("doctor@shifoai.uz");
  const [password, setPassword] = useState("");
  const [clinicSlug, setClinicSlug] = useState("");
  const [needsClinicSlug, setNeedsClinicSlug] = useState(false);
  const [pendingOauth, setPendingOauth] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    identifier?: string;
    password?: string;
    clinicSlug?: string;
  }>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [providers, setProviders] = useState<AuthProvidersResponse>({
    google: false,
    telegram: false,
    telegramBotUsername: null,
  });
  const [telegramBusy, setTelegramBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const widgetHost = useRef<HTMLDivElement | null>(null);
  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const oauthCode = searchParams.get("oauth");

  const finishSession = useCallback(
    (session: { accessToken: string; expiresIn: number; user: { id: string } }) => {
      applySession(session as Parameters<typeof applySession>[0]);
      router.replace("/");
    },
    [applySession, router],
  );

  useEffect(() => {
    if (!loading && user) {
      router.replace("/");
    }
  }, [loading, user, router]);

  useEffect(() => {
    const api = createWebApiClient();
    void api
      .getAuthProviders()
      .then(setProviders)
      .catch(() => {
        setProviders({ google: false, telegram: false, telegramBotUsername: null });
      });
  }, []);

  useEffect(() => {
    const oauth = searchParams.get("oauth");
    const pending = searchParams.get("pending");
    const clinic = searchParams.get("clinic");
    const queryError = loginErrorMessage(searchParams.get("error"));
    if (queryError) setError(queryError);
    if (clinic === "1" && pending) {
      setNeedsClinicSlug(true);
      setPendingOauth(pending);
      setError("Bu Google akkaunt bir nechta klinikaga mos keladi. Klinika kodini kiriting.");
    }
    if (!oauth) return;
    let cancelled = false;
    setSubmitting(true);
    void createWebApiClient()
      .exchangeOauth({ code: oauth })
      .then((session) => {
        if (!cancelled) finishSession(session);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setSubmitting(false);
        if (err instanceof ApiError && err.status === 409) {
          setNeedsClinicSlug(true);
          setPendingOauth(oauth);
          setError("Bu Google akkaunt bir nechta klinikaga mos keladi. Klinika kodini kiriting.");
          return;
        }
        if (err instanceof ApiError && err.status === 403) {
          setError(err.message || AUTH_NOT_CONNECTED_MESSAGE);
          return;
        }
        setError("Kirish amalga oshmadi. Qayta urinib ko‘ring.");
      });
    return () => {
      cancelled = true;
    };
  }, [searchParams, finishSession]);

  const onTelegramAuth = useCallback(
    async (widgetUser: TelegramWidgetUser) => {
      setError(null);
      setTelegramBusy(true);
      try {
        const session = await createWebApiClient().telegramLogin({
          id: widgetUser.id,
          first_name: widgetUser.first_name,
          last_name: widgetUser.last_name,
          username: widgetUser.username,
          photo_url: widgetUser.photo_url,
          auth_date: widgetUser.auth_date,
          hash: widgetUser.hash,
        });
        finishSession(session);
      } catch (err) {
        setTelegramBusy(false);
        if (err instanceof ApiError && err.status === 403) {
          setError(err.message || AUTH_NOT_CONNECTED_MESSAGE);
        } else if (err instanceof ApiError && err.status === 429) {
          setError("Juda ko'p urinish. 15 daqiqadan keyin qayta urinib ko'ring.");
        } else {
          setError("Telegram orqali kirib bo‘lmadi.");
        }
      }
    },
    [finishSession],
  );

  useEffect(() => {
    window.onShifoTelegramAuth = (widgetUser) => {
      void onTelegramAuth(widgetUser);
    };
    return () => {
      delete window.onShifoTelegramAuth;
    };
  }, [onTelegramAuth]);

  useEffect(() => {
    if (!providers.telegram || !providers.telegramBotUsername || !widgetHost.current) return;
    widgetHost.current.innerHTML = "";
    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.async = true;
    script.setAttribute("data-telegram-login", providers.telegramBotUsername);
    script.setAttribute("data-size", "large");
    script.setAttribute("data-radius", "12");
    script.setAttribute("data-onauth", "onShifoTelegramAuth(user)");
    script.setAttribute("data-request-access", "write");
    widgetHost.current.appendChild(script);
  }, [providers.telegram, providers.telegramBotUsername]);

  useEffect(() => {
    return () => {
      if (pollTimer.current) clearInterval(pollTimer.current);
    };
  }, []);

  if (loading || user || (oauthCode && submitting && !pendingOauth)) {
    return <PageLoader />;
  }

  if (telegram) {
    return (
      <div className="shifo-login-page">
        <p>Telegram akkauntingiz ulanmagan. Avval veb-paneldan Shifokor botini ulang.</p>
      </div>
    );
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    const nextErrors: { identifier?: string; password?: string; clinicSlug?: string } = {};
    if (pendingOauth) {
      if (!clinicSlug.trim()) nextErrors.clinicSlug = "Klinika kodini kiriting.";
      setFieldErrors(nextErrors);
      if (Object.keys(nextErrors).length > 0) return;
      setSubmitting(true);
      try {
        const session = await createWebApiClient().exchangeOauth({
          code: pendingOauth,
          clinicSlug: clinicSlug.trim(),
        });
        finishSession(session);
      } catch (err) {
        setSubmitting(false);
        if (err instanceof ApiError && err.status === 403) {
          setError(err.message || AUTH_NOT_CONNECTED_MESSAGE);
        } else {
          setError("Klinika kodi mos kelmadi.");
        }
      }
      return;
    }
    if (!identifier.trim()) {
      nextErrors.identifier = "Email yoki telefonni kiriting.";
    }
    if (!password) {
      nextErrors.password = "Parolni kiriting.";
    } else if (password.length < 8) {
      nextErrors.password = "Parol kamida 8 ta belgidan iborat bo'lishi kerak.";
    }
    if (needsClinicSlug && !clinicSlug.trim()) {
      nextErrors.clinicSlug = "Klinika kodini kiriting.";
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }
    setSubmitting(true);
    try {
      await login(identifier.trim(), password, clinicSlug.trim() || undefined);
      router.replace("/");
    } catch (err) {
      setSubmitting(false);
      if (err instanceof ApiError && err.status === 429) {
        setError("Juda ko'p urinish. 15 daqiqadan keyin qayta urinib ko'ring.");
      } else if (err instanceof ApiError && err.status === 409) {
        setNeedsClinicSlug(true);
        setError("Bu email yoki telefon bir nechta klinikada bor. Klinika kodini kiriting.");
      } else {
        setError("Email/telefon yoki parol noto'g'ri.");
      }
    }
  }

  async function startTelegramBotLogin(): Promise<void> {
    setError(null);
    setTelegramBusy(true);
    try {
      const started = await createWebApiClient().startTelegramWebLogin();
      window.open(started.deepLink, "_blank", "noopener,noreferrer");
      if (pollTimer.current) clearInterval(pollTimer.current);
      pollTimer.current = setInterval(() => {
        void createWebApiClient()
          .telegramWebLoginStatus(started.token)
          .then((status) => {
            if (status.status === "pending") return;
            if (pollTimer.current) clearInterval(pollTimer.current);
            if (status.status === "ready") {
              finishSession(status.session);
              return;
            }
            setError(status.message);
            setTelegramBusy(false);
          })
          .catch(() => {
            if (pollTimer.current) clearInterval(pollTimer.current);
            setError("Telegram orqali kirib bo‘lmadi.");
            setTelegramBusy(false);
          });
      }, 2000);
    } catch (err) {
      setTelegramBusy(false);
      setError(err instanceof ApiError ? err.message : "Telegram orqali kirib bo‘lmadi.");
    }
  }

  const socialBusy = submitting || telegramBusy || googleBusy;
  const showSocial = providers.google || providers.telegram;

  return (
    <div className="shifo-login-page">
      <div className="shifo-login-card">
        <BrandLogo markSize={72} className="shifo-login-brand" />
        <h1>Kabinetga kirish</h1>
        <p>Yakka stomatolog kabineti uchun shifokor paneli.</p>
        <form className="shifo-stack" onSubmit={onSubmit} noValidate>
          {pendingOauth ? null : (
            <>
              <Field label="Email yoki telefon" error={fieldErrors.identifier}>
                <Input
                  name="identifier"
                  autoComplete="username"
                  value={identifier}
                  error={Boolean(fieldErrors.identifier)}
                  onChange={(event) => setIdentifier(event.target.value)}
                />
              </Field>
            </>
          )}
          {needsClinicSlug ? (
            <Field label="Klinika kodi" error={fieldErrors.clinicSlug}>
              <Input
                name="clinicSlug"
                autoComplete="organization"
                value={clinicSlug}
                error={Boolean(fieldErrors.clinicSlug)}
                onChange={(event) => setClinicSlug(event.target.value)}
              />
            </Field>
          ) : null}
          {pendingOauth ? null : (
            <Field label="Parol" error={fieldErrors.password}>
              <div className="shifo-password">
                <Input
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  error={Boolean(fieldErrors.password)}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <button
                  type="button"
                  className="shifo-password-toggle"
                  aria-label={showPassword ? "Parolni yashirish" : "Parolni ko'rsatish"}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((value) => !value)}
                >
                  {showPassword ? (
                    <EyeOff size={24} strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Eye size={24} strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>
              </div>
            </Field>
          )}
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Button
            type="submit"
            className="shifo-button-block shifo-button-lg"
            loading={submitting}
            disabled={socialBusy && !submitting}
          >
            {submitting ? "Kirilmoqda…" : pendingOauth ? "Klinikani tanlash" : "Kirish"}
          </Button>
        </form>
        {showSocial ? (
          <div className="shifo-login-social">
            <div className="shifo-login-divider" role="separator">
              <span>yoki</span>
            </div>
            {providers.google ? (
              <a
                className={[
                  "shifo-button",
                  "shifo-button-secondary",
                  "shifo-button-block",
                  "shifo-button-lg",
                  googleBusy ? "shifo-button-loading" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                href="/api/v1/auth/google/start"
                aria-busy={googleBusy || undefined}
                aria-disabled={socialBusy || undefined}
                onClick={(event) => {
                  if (socialBusy) {
                    event.preventDefault();
                    return;
                  }
                  setGoogleBusy(true);
                }}
              >
                {googleBusy ? <Spinner /> : null}
                {googleBusy ? "Google ochilmoqda…" : "Google bilan kirish"}
              </a>
            ) : null}
            {providers.telegram ? (
              <>
                <div ref={widgetHost} className="shifo-login-telegram-widget" />
                <Button
                  type="button"
                  variant="secondary"
                  className="shifo-button-block shifo-button-lg"
                  loading={telegramBusy}
                  disabled={socialBusy && !telegramBusy}
                  onClick={() => void startTelegramBotLogin()}
                >
                  {telegramBusy ? "Telegram kutilmoqda…" : "Telegram orqali kirish"}
                </Button>
              </>
            ) : null}
          </div>
        ) : null}
        <p className="shifo-login-footer">
          Pilot sinovi.{" "}
          <Link href="/privacy">Maxfiylik va pilot shartlari</Link>
        </p>
      </div>
    </div>
  );
}
