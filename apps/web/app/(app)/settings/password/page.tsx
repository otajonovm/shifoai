"use client";

import { FormEvent, useState } from "react";
import { ApiError } from "@shifoai/api-client";
import { Alert, Button, Field, Input } from "@shifoai/ui";
import { AppShell } from "../../../../components/app-shell";
import { SettingsBack } from "../../../../components/settings-back";
import { useToast } from "../../../../components/use-toast";
import { useAuth } from "../../../../lib/auth-context";

export default function PasswordSettingsPage() {
  const { api } = useAuth();
  const { show, toast } = useToast();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!currentPassword) nextErrors.currentPassword = "Joriy parolni kiriting.";
    if (newPassword.length < 8) {
      nextErrors.newPassword = "Yangi parol kamida 8 ta belgidan iborat bo'lishi kerak.";
    }
    if (confirmPassword !== newPassword) {
      nextErrors.confirmPassword = "Yangi parollar mos kelmadi.";
    }
    setErrors(nextErrors);
    setFormError(null);
    if (Object.keys(nextErrors).length > 0) return;

    setBusy(true);
    try {
      await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      show("success", "Parol yangilandi. Boshqa qurilmalardagi sessiyalar yopildi.");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setFormError("Joriy parol noto'g'ri.");
      } else {
        setFormError(err instanceof ApiError ? err.message : "Parolni o'zgartirib bo'lmadi.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell title="Parolni o'zgartirish">
      <SettingsBack />
      {toast}
      <form className="shifo-form" onSubmit={(event) => void onSubmit(event)}>
        {formError ? <Alert tone="danger">{formError}</Alert> : null}
        <Field label="Joriy parol" error={errors.currentPassword}>
          <Input
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            error={Boolean(errors.currentPassword)}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
        </Field>
        <Field label="Yangi parol" error={errors.newPassword}>
          <Input
            type="password"
            autoComplete="new-password"
            value={newPassword}
            error={Boolean(errors.newPassword)}
            onChange={(event) => setNewPassword(event.target.value)}
          />
        </Field>
        <Field label="Yangi parolni tasdiqlang" error={errors.confirmPassword}>
          <Input
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            error={Boolean(errors.confirmPassword)}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />
        </Field>
        <Button type="submit" disabled={busy}>
          {busy ? "Saqlanmoqda…" : "Parolni o'zgartirish"}
        </Button>
      </form>
    </AppShell>
  );
}
