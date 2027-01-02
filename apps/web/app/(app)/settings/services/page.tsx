"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { Button, Field, Input, Modal, Switch } from "@shifoai/ui";
import type { Service } from "@shifoai/schemas";
import { ApiError } from "@shifoai/api-client";
import { AppShell } from "../../../../components/app-shell";
import { SettingsListSkeleton } from "../../../../components/skeletons";
import { SettingsBack } from "../../../../components/settings-back";
import { useToast } from "../../../../components/use-toast";
import { useAuth } from "../../../../lib/auth-context";
import { formatUzs } from "../../../../lib/format";

interface ServiceForm {
  name: string;
  durationMinutes: number;
  priceUzs: number;
}

type Dialog =
  | { mode: "create" }
  | { mode: "edit"; service: Service; confirmingDelete: boolean };

const DEFAULT_FORM: ServiceForm = { name: "", durationMinutes: 30, priceUzs: 100000 };

export default function ServicesSettingsPage() {
  const { api, loading: authLoading, accessToken } = useAuth();
  const { show, toast } = useToast();
  const [services, setServices] = useState<Service[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [form, setForm] = useState<ServiceForm>(DEFAULT_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async (): Promise<void> => {
    setServices(await api.listServices());
  }, [api]);

  useEffect(() => {
    if (authLoading || !accessToken) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const next = await api.listServices();
        if (!cancelled) {
          setServices(next);
          setLoaded(true);
        }
      } catch {
        if (!cancelled) {
          show("danger", "Xizmatlarni yuklab bo'lmadi.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, accessToken, api, show]);

  function openCreate(): void {
    setForm(DEFAULT_FORM);
    setErrors({});
    setDialog({ mode: "create" });
  }

  function openEdit(service: Service): void {
    setForm({
      name: service.name,
      durationMinutes: service.durationMinutes,
      priceUzs: service.priceUzs,
    });
    setErrors({});
    setDialog({ mode: "edit", service, confirmingDelete: false });
  }

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (!form.name.trim()) {
      next.name = "Xizmat nomini kiriting.";
    }
    if (form.durationMinutes < 5) {
      next.durationMinutes = "Davomiylik kamida 5 daqiqa bo'lishi kerak.";
    }
    if (form.priceUzs < 0) {
      next.priceUzs = "Narx manfiy bo'lishi mumkin emas.";
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function toggleService(service: Service): Promise<void> {
    try {
      await api.updateService(service.id, { isActive: !service.isActive });
      await reload();
      show("success", service.isActive ? "Xizmat nofaol qilindi." : "Xizmat faollashtirildi.");
    } catch {
      show("danger", "Xizmat holatini o'zgartirib bo'lmadi.");
    }
  }

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!dialog || !validate()) {
      return;
    }
    setBusy(true);
    try {
      if (dialog.mode === "create") {
        await api.createService({
          name: form.name.trim(),
          durationMinutes: form.durationMinutes,
          priceUzs: form.priceUzs,
          isActive: true,
          sortOrder: services.length + 1,
        });
        show("success", "Xizmat qo'shildi.");
      } else {
        await api.updateService(dialog.service.id, {
          name: form.name.trim(),
          durationMinutes: form.durationMinutes,
          priceUzs: form.priceUzs,
        });
        show("success", "Xizmat yangilandi.");
      }
      setDialog(null);
      await reload();
    } catch (err) {
      show(
        "danger",
        err instanceof ApiError
          ? err.message
          : dialog.mode === "create"
            ? "Xizmatni qo'shib bo'lmadi."
            : "Xizmatni yangilab bo'lmadi.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete(): Promise<void> {
    if (!dialog || dialog.mode !== "edit") {
      return;
    }
    setBusy(true);
    try {
      await api.deleteService(dialog.service.id);
      setDialog(null);
      await reload();
      show("success", "Xizmat o'chirildi.");
    } catch {
      show("danger", "Xizmatni o'chirib bo'lmadi.");
    } finally {
      setBusy(false);
    }
  }

  const confirming = dialog?.mode === "edit" && dialog.confirmingDelete;
  const modalTitle = confirming
    ? "Xizmatni o'chirish"
    : dialog?.mode === "create"
      ? "Yangi xizmat"
      : "Xizmatni tahrirlash";

  return (
    <AppShell title="Xizmatlar va narxlar">
      <div className="shifo-stack shifo-settings-page">
        <SettingsBack />
        {toast}
        <div>
          <Button type="button" onClick={openCreate}>
            <Plus size={24} strokeWidth={1.75} aria-hidden="true" />
            Xizmat qo'shish
          </Button>
        </div>

        {!loaded ? (
          <SettingsListSkeleton />
        ) : loaded && services.length === 0 ? (
          <p className="shifo-empty">Hozircha xizmat yo'q.</p>
        ) : (
          <ul className="shifo-service-list" aria-label="Xizmatlar">
            {services.map((service) => (
              <li key={service.id}>
                <div
                  className={`shifo-service-row${service.isActive ? "" : " shifo-service-row-inactive"}`}
                >
                  <button
                    type="button"
                    className="shifo-service-main"
                    onClick={() => openEdit(service)}
                    aria-label={`${service.name} — tahrirlash`}
                  >
                    <span className="shifo-service-text">
                      <span className="shifo-service-name">{service.name}</span>
                      <span className="shifo-service-meta">
                        {formatUzs(service.priceUzs)} · {service.durationMinutes} daq
                      </span>
                    </span>
                    <ChevronRight size={24} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                  <Switch
                    hideLabel
                    label={`${service.name}: ${service.isActive ? "faol" : "nofaol"}`}
                    checked={service.isActive}
                    onChange={() => {
                      void toggleService(service);
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Modal open={dialog !== null} title={modalTitle} onClose={() => setDialog(null)}>
        {confirming && dialog?.mode === "edit" ? (
          <div className="shifo-stack">
            <p style={{ margin: 0 }}>
              «{dialog.service.name}» xizmatini o'chirishni tasdiqlaysizmi? Bu amalni qaytarib
              bo'lmaydi.
            </p>
            <div className="shifo-modal-actions">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setDialog({ ...dialog, confirmingDelete: false })}
              >
                Bekor qilish
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={busy}
                onClick={() => void confirmDelete()}
              >
                O'chirish
              </Button>
            </div>
          </div>
        ) : (
          <form className="shifo-stack" onSubmit={submit} noValidate>
            <Field label="Nomi" error={errors.name}>
              <Input
                value={form.name}
                error={Boolean(errors.name)}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
            </Field>
            <Field label="Davomiylik (daq)" error={errors.durationMinutes}>
              <Input
                type="number"
                min={5}
                value={form.durationMinutes}
                error={Boolean(errors.durationMinutes)}
                onChange={(event) =>
                  setForm({ ...form, durationMinutes: Number(event.target.value) })
                }
              />
            </Field>
            <Field label="Narx (so'm)" error={errors.priceUzs}>
              <Input
                type="number"
                min={0}
                value={form.priceUzs}
                error={Boolean(errors.priceUzs)}
                onChange={(event) => setForm({ ...form, priceUzs: Number(event.target.value) })}
              />
            </Field>
            <div className="shifo-modal-actions">
              <Button type="button" variant="secondary" onClick={() => setDialog(null)}>
                Bekor qilish
              </Button>
              <Button type="submit" loading={busy}>
                Saqlash
              </Button>
            </div>
            {dialog?.mode === "edit" ? (
              <Button
                type="button"
                variant="danger"
                className="shifo-service-delete"
                onClick={() => setDialog({ ...dialog, confirmingDelete: true })}
              >
                Xizmatni o'chirish
              </Button>
            ) : null}
          </form>
        )}
      </Modal>
    </AppShell>
  );
}
