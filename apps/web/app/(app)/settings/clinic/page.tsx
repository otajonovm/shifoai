"use client";

import { FormEvent, useEffect, useState } from "react";
import { Button, Card, Field, Input, Textarea } from "@shifoai/ui";
import type { ClinicSettings } from "@shifoai/schemas";
import { ApiError } from "@shifoai/api-client";
import { AppShell } from "../../../../components/app-shell";
import { SettingsFormSkeleton } from "../../../../components/skeletons";
import { SettingsBack } from "../../../../components/settings-back";
import { useToast } from "../../../../components/use-toast";
import { useAuth } from "../../../../lib/auth-context";
import { formatTimezone } from "../../../../lib/format";

export default function ClinicSettingsPage() {
  const { api, loading: authLoading, accessToken } = useAuth();
  const { show, toast } = useToast();
  const [settings, setSettings] = useState<ClinicSettings | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (authLoading || !accessToken) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const next = await api.getClinicSettings();
        if (!cancelled) {
          setSettings(next);
        }
      } catch {
        if (!cancelled) {
          show("danger", "Sozlamalarni yuklab bo'lmadi.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, accessToken, api, show]);

  async function saveSettings(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!settings) {
      return;
    }
    const nextErrors: Record<string, string> = {};
    if (!settings.name.trim()) {
      nextErrors.name = "Kabinet nomini kiriting.";
    }
    if (!settings.doctorName.trim()) {
      nextErrors.doctorName = "Shifokor ismini kiriting.";
    }
    if (settings.phoneE164 && !/^\+998\d{9}$/.test(settings.phoneE164)) {
      nextErrors.phoneE164 = "Telefon +998XXXXXXXXX formatida bo'lishi kerak.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }
    setBusy(true);
    try {
      const saved = await api.updateClinicSettings({
        name: settings.name.trim(),
        doctorName: settings.doctorName.trim(),
        phoneE164: settings.phoneE164,
        address: settings.address,
        slotBufferMinutes: settings.slotBufferMinutes,
      });
      setSettings(saved);
      show("success", "Kabinet ma'lumotlari saqlandi.");
    } catch (err) {
      show(
        "danger",
        err instanceof ApiError ? err.message : "Kabinet ma'lumotlarini saqlab bo'lmadi.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell title="Kabinet ma'lumotlari">
      <div className="shifo-stack shifo-settings-page">
        <SettingsBack />
        {toast}
        <Card>
          {settings ? (
            <form className="shifo-stack" onSubmit={saveSettings} noValidate>
              <Field label="Kabinet nomi" error={errors.name}>
                <Input
                  value={settings.name}
                  error={Boolean(errors.name)}
                  onChange={(event) => setSettings({ ...settings, name: event.target.value })}
                />
              </Field>
              <Field label="Shifokor ismi" error={errors.doctorName}>
                <Input
                  value={settings.doctorName}
                  error={Boolean(errors.doctorName)}
                  onChange={(event) =>
                    setSettings({ ...settings, doctorName: event.target.value })
                  }
                />
              </Field>
              <Field label="Telefon" error={errors.phoneE164}>
                <Input
                  value={settings.phoneE164 ?? ""}
                  error={Boolean(errors.phoneE164)}
                  onChange={(event) =>
                    setSettings({ ...settings, phoneE164: event.target.value || null })
                  }
                  placeholder="+998901234567"
                />
              </Field>
              <Field label="Manzil">
                <Textarea
                  value={settings.address ?? ""}
                  onChange={(event) =>
                    setSettings({ ...settings, address: event.target.value || null })
                  }
                />
              </Field>
              <Field label="Tozalash vaqti (daqiqa)">
                <Input
                  type="number"
                  min={0}
                  max={120}
                  value={settings.slotBufferMinutes}
                  onChange={(event) =>
                    setSettings({
                      ...settings,
                      slotBufferMinutes: Number(event.target.value),
                    })
                  }
                />
              </Field>
              <p className="shifo-field-hint">
                Vaqt zonasi: {formatTimezone(settings.timezone)}
              </p>
              <Button type="submit" loading={busy}>
                Saqlash
              </Button>
            </form>
          ) : (
            <SettingsFormSkeleton />
          )}
        </Card>
      </div>
    </AppShell>
  );
}
