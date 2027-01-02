"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Field, Input, PageLoader } from "@shifoai/ui";
import { ApiError } from "@shifoai/api-client";
import { BrandLogo } from "../../../components/brand-logo";
import { createWebApiClient } from "../../../lib/api";
import { useAdminAuth } from "../../../lib/admin-auth";

type Step = "password" | "totp" | "enroll";

export default function AdminLoginPage() {
  const router = useRouter();
  const { setSession, admin, loading } = useAdminAuth();
  const [step, setStep] = useState<Step>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState("");
  const [secret, setSecret] = useState("");
  const [qr, setQr] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && admin) {
      router.replace("/admin");
    }
  }, [admin, loading, router]);

  async function onPassword(event: FormEvent): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await createWebApiClient().adminLogin({ email, password });
      setChallenge(result.challengeToken);
      if (result.status === "enroll_required") {
        const enroll = await createWebApiClient().adminEnrollStart({
          challengeToken: result.challengeToken,
        });
        setSecret(enroll.secret);
        setQr(enroll.qrDataUrl);
        setStep("enroll");
      } else {
        setStep("totp");
      }
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 429
          ? "Juda ko'p urinish. 15 daqiqadan keyin qayta urinib ko'ring."
          : "Email yoki parol noto'g'ri.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function onCode(event: FormEvent): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const session =
        step === "enroll"
          ? await createWebApiClient().adminEnrollConfirm({ challengeToken: challenge, totpCode: code })
          : await createWebApiClient().adminTotp({ challengeToken: challenge, totpCode: code });
      setSession(session.accessToken, session.admin);
      router.replace("/admin");
    } catch {
      setBusy(false);
      setError("Tasdiqlash kodi noto'g'ri.");
    }
  }

  if (loading || admin) {
    return <PageLoader />;
  }

  return (
    <div className="admin-login">
      <form className="admin-login-card" onSubmit={step === "password" ? onPassword : onCode}>
        <BrandLogo markSize={56} />
        <h1>Super Admin kirish</h1>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {step === "password" ? (
          <div className="shifo-login-step">
            <Field label="Email">
              <Input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required />
            </Field>
            <Field label="Parol">
              <Input
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                type="password"
                required
              />
            </Field>
            <Button type="submit" loading={busy}>
              {busy ? "Tekshirilmoqda…" : "Davom etish"}
            </Button>
          </div>
        ) : (
          <div className="shifo-login-step">
            {step === "enroll" ? (
              <>
                <p className="admin-muted">
                  Authenticator ilovasiga QR kodni skanerlang yoki maxfiy kalitni kiriting.
                </p>
                {qr ? <img className="admin-qr" src={qr} alt="TOTP QR kod" /> : null}
                <p>
                  Maxfiy kalit: <code>{secret}</code>
                </p>
              </>
            ) : (
              <p className="admin-muted">Authenticator ilovasidagi 6 xonali kodni kiriting.</p>
            )}
            <Field label="Tasdiqlash kodi">
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                inputMode="numeric"
                pattern="\d{6}"
                required
              />
            </Field>
            <Button type="submit" loading={busy}>
              {busy ? "Kirilmoqda…" : "Kirish"}
            </Button>
          </div>
        )}
      </form>
    </div>
  );
}
