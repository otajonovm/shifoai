"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Field, Input } from "@shifoai/ui";
import { ApiError } from "@shifoai/api-client";
import { useAuth } from "../../lib/auth-context";

export default function LoginPage() {
  const router = useRouter();
  const { login, user, loading } = useAuth();
  const [identifier, setIdentifier] = useState("doctor@shifoai.uz");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && user) {
      router.replace("/");
    }
  }, [loading, user, router]);

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(identifier.trim(), password);
      router.replace("/");
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        setError("Juda ko'p urinish. 15 daqiqadan keyin qayta urinib ko'ring.");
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
        <div className="shifo-brand" style={{ padding: 0 }}>
          <span className="shifo-mark" aria-hidden="true" />
          <p className="shifo-wordmark">ShifoAI</p>
        </div>
        <h1>Kabinetga kirish</h1>
        <p>Yakka stomatolog kabineti uchun shifokor paneli.</p>
        <form className="shifo-stack" onSubmit={onSubmit}>
          <Field label="Email yoki telefon">
            <Input
              name="identifier"
              autoComplete="username"
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
              required
            />
          </Field>
          <Field label="Parol">
            <Input
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={8}
            />
          </Field>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Button type="submit" disabled={submitting}>
            {submitting ? "Kirilmoqda…" : "Kirish"}
          </Button>
        </form>
      </div>
    </div>
  );
}
