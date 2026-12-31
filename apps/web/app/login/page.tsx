"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { Alert, Button, Field, Input } from "@shifoai/ui";
import { ApiError } from "@shifoai/api-client";
import { BrandLogo } from "../../components/brand-logo";
import { useAuth } from "../../lib/auth-context";

export default function LoginPage() {
  const router = useRouter();
  const { login, user, loading, telegram } = useAuth();
  const [identifier, setIdentifier] = useState("doctor@shifoai.uz");
  const [password, setPassword] = useState("");
  const [clinicSlug, setClinicSlug] = useState("");
  const [needsClinicSlug, setNeedsClinicSlug] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    identifier?: string;
    password?: string;
    clinicSlug?: string;
  }>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (!loading && user) {
      router.replace("/");
    }
  }, [loading, user, router]);

  if (telegram) {
    return (
      <div className="shifo-login-page">
        <p>
          {loading
            ? "Yuklanmoqda…"
            : user
              ? "Yuklanmoqda…"
              : "Telegram akkauntingiz ulanmagan. Avval veb-paneldan Shifokor botini ulang."}
        </p>
      </div>
    );
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    const nextErrors: { identifier?: string; password?: string; clinicSlug?: string } = {};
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
      if (err instanceof ApiError && err.status === 429) {
        setError("Juda ko'p urinish. 15 daqiqadan keyin qayta urinib ko'ring.");
      } else if (err instanceof ApiError && err.status === 409) {
        setNeedsClinicSlug(true);
        setError("Bu email yoki telefon bir nechta klinikada bor. Klinika kodini kiriting.");
      } else {
        setError("Email/telefon yoki parol noto'g'ri.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="shifo-login-page">
      <div className="shifo-login-card">
        <BrandLogo markSize={72} className="shifo-login-brand" />
        <h1>Kabinetga kirish</h1>
        <p>Yakka stomatolog kabineti uchun shifokor paneli.</p>
        <form className="shifo-stack" onSubmit={onSubmit} noValidate>
          <Field label="Email yoki telefon" error={fieldErrors.identifier}>
            <Input
              name="identifier"
              autoComplete="username"
              value={identifier}
              error={Boolean(fieldErrors.identifier)}
              onChange={(event) => setIdentifier(event.target.value)}
            />
          </Field>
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
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Button type="submit" className="shifo-button-block shifo-button-lg" disabled={submitting}>
            {submitting ? "Kirilmoqda…" : "Kirish"}
          </Button>
        </form>
        <p className="shifo-login-footer">
          Pilot sinovi.{" "}
          <Link href="/privacy">Maxfiylik va pilot shartlari</Link>
        </p>
      </div>
    </div>
  );
}
