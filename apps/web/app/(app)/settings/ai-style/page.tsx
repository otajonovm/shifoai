"use client";

import { FormEvent, useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { ApiError } from "@shifoai/api-client";
import type { AiStyleSettings } from "@shifoai/schemas";
import { Alert, Badge, Button, Card, Field, Input, Switch, Textarea } from "@shifoai/ui";
import { AppShell } from "../../../../components/app-shell";
import { SettingsFormSkeleton } from "../../../../components/skeletons";
import { FeatureGate } from "../../../../components/feature-gate";
import { SettingsBack } from "../../../../components/settings-back";
import { useToast } from "../../../../components/use-toast";
import { useAuth } from "../../../../lib/auth-context";

function formatWhen(value: string | null): string {
  if (!value) return "Hali yangilanmagan";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("uz-UZ", {
    timeZone: "Asia/Tashkent",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formalityLabel(value: string): string {
  if (value === "sen") return "Senlab";
  if (value === "siz") return "Sizlab";
  return "Aralash";
}

export default function AiStyleSettingsPage() {
  const { api, loading: authLoading, accessToken } = useAuth();
  const { show, toast } = useToast();
  const [settings, setSettings] = useState<AiStyleSettings | null>(null);
  const [notes, setNotes] = useState("");
  const [tone, setTone] = useState("");
  const [paste, setPaste] = useState("");
  const [senderName, setSenderName] = useState("");
  const [fileName, setFileName] = useState("");
  const [exportJson, setExportJson] = useState("");
  const [busy, setBusy] = useState(false);

  function apply(next: AiStyleSettings): void {
    setSettings(next);
    setNotes(next.customNotes ?? "");
    setTone(next.profile?.toneSummary ?? "");
  }

  useEffect(() => {
    if (authLoading || !accessToken) return;
    let cancelled = false;
    void (async () => {
      try {
        const next = await api.getAiStyleSettings();
        if (!cancelled) apply(next);
      } catch {
        if (!cancelled) show("danger", "Uslub profilini yuklab bo'lmadi.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, accessToken, api, show]);

  async function run(action: () => Promise<AiStyleSettings>, ok: string): Promise<void> {
    setBusy(true);
    try {
      apply(await action());
      show("success", ok);
    } catch (err) {
      show("danger", err instanceof ApiError ? err.message : "Amal bajarilmadi.");
    } finally {
      setBusy(false);
    }
  }

  async function onFile(file: File | undefined): Promise<void> {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      show("danger", "Fayl 5 MB dan katta.");
      return;
    }
    setFileName(file.name);
    setExportJson(await file.text());
  }

  async function saveProfile(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!settings) return;
    await run(
      () =>
        api.updateAiStyleSettings({
          enabled: settings.enabled,
          customNotes: notes.trim() ? notes.trim() : null,
          ...(tone.trim() ? { toneSummary: tone.trim() } : {}),
        }),
      "Uslub sozlamalari saqlandi.",
    );
  }

  const profile = settings?.profile ?? null;

  return (
    <AppShell title="Shifokor uslubi">
      <FeatureGate feature="ai_style_learning">
      <div className="shifo-stack shifo-settings-page">
        <SettingsBack />
        {toast}

        {!settings ? (
          <SettingsFormSkeleton rows={4} />
        ) : (
          <>
            <Card>
              <div className="shifo-card-head">
                <h2>
                  <Sparkles size={18} aria-hidden="true" /> Joriy uslub
                </h2>
                <Badge tone={settings.enabled && profile ? "success" : "neutral"}>
                  {settings.enabled && profile ? "Yoqilgan" : "O'chiq"}
                </Badge>
              </div>
              <p className="shifo-muted shifo-tg-lead">
                ShifoAI sizning tabiiy yozishingizni o'rganadi. Bemor ma'lumotlari tahlildan oldin
                maskalanadi. Xavfsizlik qoidalari har doim uslubdan ustun.
              </p>
              <form className="shifo-stack" onSubmit={(event) => void saveProfile(event)}>
                <Switch
                  checked={settings.enabled}
                  onChange={(enabled) => setSettings({ ...settings, enabled })}
                  label="AI javoblarida uslubimni ishlatish"
                />
                {profile ? (
                  <dl className="shifo-tg-meta">
                    <div>
                      <dt>Ohang</dt>
                      <dd>{profile.toneSummary}</dd>
                    </div>
                    <div>
                      <dt>Salomlashish</dt>
                      <dd>{profile.greetingHabits}</dd>
                    </div>
                    <div>
                      <dt>Murojaat</dt>
                      <dd>{formalityLabel(profile.formality)}</dd>
                    </div>
                    <div>
                      <dt>Namunalar</dt>
                      <dd>{settings.sampleCount} ta</dd>
                    </div>
                    <div>
                      <dt>Yangilangan</dt>
                      <dd>{formatWhen(settings.updatedAt)}</dd>
                    </div>
                  </dl>
                ) : (
                  <Alert tone="info" title="Hali uslub yo'q">
                    Quyidagi 3 usuldan biri bilan 5–10 ta odatiy javobingizni bering.
                  </Alert>
                )}
                {profile?.signaturePhrases.length ? (
                  <p className="shifo-muted">
                    Tez-tez iboralar: {profile.signaturePhrases.join(" · ")}
                  </p>
                ) : null}
                <Field label="Ohang xulosasi">
                  <Textarea
                    value={tone}
                    onChange={(event) => setTone(event.target.value)}
                    rows={3}
                    placeholder="Masalan: iliq, sizlab, qisqa javoblar"
                  />
                </Field>
                <Field label="Qo'shimcha ko'rsatmalar">
                  <Textarea
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    rows={3}
                    placeholder="Masalan: har doim Assalomu alaykum deb boshlang"
                  />
                </Field>
                <div className="shifo-tg-actions">
                  <Button type="submit" loading={busy}>
                    Saqlash
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      void run(() => api.updateAiStyleSettings({ reset: true }), "Uslub tozalandi.")
                    }
                  >
                    Profilni tozalash
                  </Button>
                </div>
              </form>
            </Card>

            <Card>
              <div className="shifo-card-head">
                <h2>1. Telegram eksportini yuklash</h2>
              </div>
              <p className="shifo-muted">
                Telegram Desktop → kerakli chat yoki barcha chatlar → Export chat history → JSON.
                Keyin hosil bo'lgan result.json faylini shu yerga yuklang.
              </p>
              <div className="shifo-stack">
                <Field label="result.json">
                  <Input
                    type="file"
                    accept="application/json,.json"
                    onChange={(event) => void onFile(event.target.files?.[0])}
                  />
                </Field>
                {fileName ? <p className="shifo-muted">Tanlangan fayl: {fileName}</p> : null}
                <Field label="Yuboruvchi ismi (ixtiyoriy)">
                  <Input
                    value={senderName}
                    onChange={(event) => setSenderName(event.target.value)}
                    placeholder="Telegramdagi ismingiz"
                  />
                </Field>
                <div className="shifo-tg-actions">
                  <Button
                    type="button"
                    disabled={busy || !exportJson}
                    onClick={() =>
                      void run(
                        () =>
                          api.importAiStyleTelegram({
                            exportJson,
                            ...(senderName.trim() ? { senderName: senderName.trim() } : {}),
                          }),
                        "Telegram eksportidan uslub yangilandi.",
                      )
                    }
                  >
                    Eksportni tahlil qilish
                  </Button>
                </div>
              </div>
            </Card>

            <Card>
              <div className="shifo-card-head">
                <h2>2. Namuna xabarlarni kiritish</h2>
              </div>
              <p className="shifo-muted">
                Bemorlarga odatda yozadigan 5–10 ta javobingizni joylashtiring. Har bir javob yangi
                qatorda bo'lsin.
              </p>
              <Field label="Namuna javoblar">
                <Textarea
                  value={paste}
                  onChange={(event) => setPaste(event.target.value)}
                  rows={8}
                  placeholder={"Assalomu alaykum, ertaga 10:00 bo'sh.\nXo'p, yozib qo'ydim."}
                />
              </Field>
              <div className="shifo-tg-actions">
                <Button
                  type="button"
                  disabled={busy || paste.trim().length < 8}
                  onClick={() =>
                    void run(
                      () => api.analyzeAiStyleText({ text: paste }),
                      "Namunalardan uslub yangilandi.",
                    )
                  }
                >
                  Namunalarni tahlil qilish
                </Button>
              </div>
            </Card>

            <Card>
              <div className="shifo-card-head">
                <h2>3. Jonli chatlardan yangilash</h2>
              </div>
              <p className="shifo-muted">
                Telegram Business va ShifoAI panelidan yozgan so'nggi javoblaringiz qayta tahlil
                qilinadi. Hozir {settings.liveReplyCount} ta jonli shifokor javobi bor.
              </p>
              <div className="shifo-tg-actions">
                <Button
                  type="button"
                  disabled={busy || !settings.liveRepliesAvailable}
                  onClick={() =>
                    void run(() => api.refreshAiStyleLive(), "Jonli chatlardan uslub yangilandi.")
                  }
                >
                  Jonli chatlardan yangilash
                </Button>
              </div>
            </Card>
          </>
        )}
      </div>
      </FeatureGate>
    </AppShell>
  );
}
