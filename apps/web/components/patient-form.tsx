"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  duplicatePhoneErrorSchema,
  type Patient,
  type PatientCreate,
  type PatientFamilyRelation,
  type PatientUpdate,
} from "@shifoai/schemas";
import { ApiError } from "@shifoai/api-client";
import { Alert, Button, Field, Input, Modal, Textarea } from "@shifoai/ui";
import { useAuth } from "../lib/auth-context";
import { formatUzPhoneDisplay, isValidUzPhone, normalizeUzPhoneInput } from "../lib/phone-uz";

const FAMILY_OPTIONS: PatientFamilyRelation[] = [
  "Farzand",
  "Turmush o'rtog'i",
  "Ota-ona",
  "Boshqa",
];

export interface PatientFormValues {
  fullName: string;
  phoneE164: string;
  birthYear: string;
  allergies: string;
  medicalNotes: string;
}

const EMPTY: PatientFormValues = {
  fullName: "",
  phoneE164: "",
  birthYear: "",
  allergies: "",
  medicalNotes: "",
};

function fromPatient(patient: Patient): PatientFormValues {
  return {
    fullName: patient.fullName,
    phoneE164: patient.phoneE164 ?? "",
    birthYear: patient.birthYear ? String(patient.birthYear) : "",
    allergies: patient.allergies ?? "",
    medicalNotes: patient.medicalNotes ?? "",
  };
}

export function PatientForm({
  open,
  mode,
  patient,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: "create" | "edit";
  patient?: Patient | null;
  onClose: () => void;
  onSaved: (patient: Patient) => void;
}) {
  const { api } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState<PatientFormValues>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<Patient[] | null>(null);
  const [familyRelation, setFamilyRelation] = useState<PatientFamilyRelation>("Farzand");

  useEffect(() => {
    if (!open) {
      return;
    }
    setForm(patient ? fromPatient(patient) : EMPTY);
    setErrors({});
    setFormError(null);
    setDuplicates(null);
    setFamilyRelation("Farzand");
  }, [open, patient]);

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (!form.fullName.trim()) {
      next.fullName = "Ism-familiyani kiriting.";
    }
    const phone = normalizeUzPhoneInput(form.phoneE164);
    if (!isValidUzPhone(phone)) {
      next.phoneE164 = "Telefon +998XXXXXXXXX formatida bo'lishi kerak.";
    }
    if (form.birthYear) {
      const year = Number(form.birthYear);
      if (!Number.isInteger(year) || year < 1900 || year > 2100) {
        next.birthYear = "Tug'ilgan yil 1900–2100 oralig'ida.";
      }
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function buildPayload(allowFamilyDuplicate: boolean): PatientCreate | PatientUpdate {
    const phoneE164 = normalizeUzPhoneInput(form.phoneE164);
    const birthYear = form.birthYear ? Number(form.birthYear) : null;
    if (mode === "create") {
      return {
        fullName: form.fullName.trim(),
        phoneE164,
        birthYear,
        allergies: form.allergies.trim() || null,
        medicalNotes: form.medicalNotes.trim() || null,
        familyRelation: allowFamilyDuplicate ? familyRelation : "O'zi",
        allowFamilyDuplicate,
      } satisfies PatientCreate;
    }
    return {
      fullName: form.fullName.trim(),
      phoneE164,
      birthYear,
      allergies: form.allergies.trim() || null,
      medicalNotes: form.medicalNotes.trim() || null,
    } satisfies PatientUpdate;
  }

  async function submit(allowFamilyDuplicate: boolean): Promise<void> {
    if (!validate()) {
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const payload = buildPayload(allowFamilyDuplicate);
      const saved =
        mode === "create"
          ? await api.createPatient(payload as PatientCreate)
          : await api.updatePatient(patient!.id, payload as PatientUpdate);
      onSaved(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const parsed = duplicatePhoneErrorSchema.safeParse(err.body);
        if (parsed.success) {
          setDuplicates(parsed.data.existingPatients);
          return;
        }
        const nested = duplicatePhoneErrorSchema.safeParse(
          err.body && typeof err.body === "object" && err.body !== null && "message" in err.body
            ? (err.body as { message: unknown }).message
            : null,
        );
        if (nested.success) {
          setDuplicates(nested.data.existingPatients);
          return;
        }
      }
      setFormError(err instanceof ApiError ? err.message : "Saqlab bo'lmadi.");
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(event: FormEvent): void {
    event.preventDefault();
    void submit(false);
  }

  return (
    <Modal
      open={open}
      title={mode === "create" ? "Yangi bemor" : "Bemorni tahrirlash"}
      onClose={onClose}
    >
      <form className="shifo-form" onSubmit={onSubmit}>
        {formError ? <Alert tone="danger">{formError}</Alert> : null}

        {duplicates && duplicates.length > 0 ? (
          <div className="shifo-duplicate-card" role="alert">
            <h3>Bu telefon allaqachon bor</h3>
            <p>
              Klinikada shu raqam bilan {duplicates.length} ta aktiv bemor topildi. Oiladan
              yangi a&apos;zo qo&apos;shishingiz yoki mavjud kartani ochishingiz mumkin.
            </p>
            <ul className="shifo-duplicate-list">
              {duplicates.map((item) => (
                <li key={item.id}>
                  <strong>{item.fullName}</strong>
                  <span>{formatUzPhoneDisplay(item.phoneE164)}</span>
                </li>
              ))}
            </ul>
            <div className="shifo-form-actions shifo-duplicate-actions">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  const first = duplicates[0];
                  if (first) {
                    onClose();
                    router.push(`/patients/${first.id}`);
                  }
                }}
              >
                Mavjud bemorni ochish
              </Button>
            </div>
            <Field label="Qarindoshlik">
              <select
                className="shifo-input"
                value={familyRelation}
                onChange={(event) =>
                  setFamilyRelation(event.target.value as PatientFamilyRelation)
                }
              >
                {FAMILY_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </Field>
            <Button
              type="button"
              disabled={busy}
              onClick={() => void submit(true)}
            >
              Oila a&apos;zosi sifatida qo&apos;shish
            </Button>
          </div>
        ) : null}

        <Field label="Ism-familiya" error={errors.fullName}>
          <Input
            value={form.fullName}
            error={Boolean(errors.fullName)}
            onChange={(event) => setForm((prev) => ({ ...prev, fullName: event.target.value }))}
            autoComplete="name"
            required
          />
        </Field>
        <Field label="Telefon (+998)" error={errors.phoneE164}>
          <Input
            value={form.phoneE164}
            error={Boolean(errors.phoneE164)}
            inputMode="tel"
            placeholder="+998 90 123 45 67"
            onChange={(event) =>
              setForm((prev) => ({
                ...prev,
                phoneE164: normalizeUzPhoneInput(event.target.value),
              }))
            }
            required
          />
        </Field>
        <Field label="Tug'ilgan yili (ixtiyoriy)" error={errors.birthYear}>
          <Input
            value={form.birthYear}
            error={Boolean(errors.birthYear)}
            inputMode="numeric"
            placeholder="1990"
            onChange={(event) =>
              setForm((prev) => ({ ...prev, birthYear: event.target.value.replace(/\D/g, "").slice(0, 4) }))
            }
          />
        </Field>
        <Field label="Allergiya (ixtiyoriy)">
          <Input
            value={form.allergies}
            onChange={(event) => setForm((prev) => ({ ...prev, allergies: event.target.value }))}
          />
        </Field>
        <Field label="Tibbiy eslatma (ixtiyoriy)">
          <Textarea
            value={form.medicalNotes}
            rows={3}
            onChange={(event) =>
              setForm((prev) => ({ ...prev, medicalNotes: event.target.value }))
            }
          />
        </Field>
        <div className="shifo-form-actions">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            Bekor
          </Button>
          <Button type="submit" disabled={busy}>
            {mode === "create" ? "Saqlash" : "Yangilash"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
