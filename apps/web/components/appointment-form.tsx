"use client";

import { FormEvent, useEffect, useState } from "react";
import type { Appointment, Patient, Service } from "@shifoai/schemas";
import { ApiError } from "@shifoai/api-client";
import { Alert, Button, Field, Input, Modal, Textarea } from "@shifoai/ui";
import { useAuth } from "../lib/auth-context";
import { formatTashkentTime, tashkentYmd } from "../lib/appointment-time";
import { formatUzPhoneDisplay } from "../lib/phone-uz";

export function AppointmentForm({
  open,
  onClose,
  onSaved,
  initialPatientId,
  editing,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (appointment: Appointment) => void;
  initialPatientId?: string | null;
  editing?: Appointment | null;
}) {
  const { api } = useAuth();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [patientId, setPatientId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [date, setDate] = useState(tashkentYmd());
  const [startAt, setStartAt] = useState("");
  const [notes, setNotes] = useState("");
  const [slots, setSlots] = useState<Array<{ startAt: string; endAt: string }>>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bufferMinutes, setBufferMinutes] = useState(5);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setNotes(editing?.notes ?? "");
    setPatientId(editing?.patientId ?? initialPatientId ?? "");
    setServiceId(editing?.serviceId ?? "");
    if (editing?.startAt) {
      setDate(tashkentYmd(new Date(editing.startAt)));
      setStartAt(editing.startAt);
    } else {
      setDate(tashkentYmd());
      setStartAt("");
    }
    void (async () => {
      const [patientList, serviceList, settings] = await Promise.all([
        api.listPatients({ limit: 100 }),
        api.listServices(),
        api.getClinicSettings(),
      ]);
      setPatients(patientList.items);
      const active = serviceList.filter((s) => s.isActive);
      setServices(active);
      setBufferMinutes(settings.slotBufferMinutes);
      if (!editing?.serviceId && active[0]) {
        setServiceId(active[0].id);
      }
    })().catch(() => setError("Ma'lumotlarni yuklab bo'lmadi."));
  }, [open, api, editing, initialPatientId]);

  useEffect(() => {
    if (!open || !serviceId || !date) return;
    let cancelled = false;
    void (async () => {
      try {
        const result = await api.getAppointmentSlots({ date, serviceId });
        if (!cancelled) setSlots(result.slots);
      } catch {
        if (!cancelled) setSlots([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, api, serviceId, date]);

  const selectedService = services.find((s) => s.id === serviceId);
  const filteredPatients = patients.filter((p) => {
    if (!q.trim()) return true;
    const needle = q.trim().toLowerCase();
    return (
      p.fullName.toLowerCase().includes(needle) ||
      (p.phoneE164 ?? "").includes(needle.replace(/\s/g, ""))
    );
  });

  async function onSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!patientId || !serviceId || !startAt) {
      setError("Bemor, xizmat va slotni tanlang.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = editing
        ? await api.updateAppointment(editing.id, {
            patientId,
            serviceId,
            startAt,
            notes: notes.trim() || null,
          })
        : await api.createAppointment({
            patientId,
            serviceId,
            startAt,
            notes: notes.trim() || null,
            source: "manual",
          });
      onSaved(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError("Bu vaqt band. Boshqa slot tanlang.");
      } else if (err instanceof ApiError && err.status === 400) {
        setError(err.message || "Bu vaqtga yozib bo'lmaydi.");
      } else {
        setError(err instanceof ApiError ? err.message : "Saqlab bo'lmadi.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      title={editing ? "Qabulni tahrirlash" : "Yangi qabul"}
      onClose={onClose}
    >
      <form className="shifo-form" onSubmit={(e) => void onSubmit(e)}>
        {error ? <Alert tone="danger">{error}</Alert> : null}

        <Field label="Bemor qidirish">
          <Input
            value={q}
            placeholder="Ism yoki telefon"
            onChange={(e) => setQ(e.target.value)}
          />
        </Field>
        <Field label="Bemor">
          <select
            className="shifo-input"
            value={patientId}
            onChange={(e) => setPatientId(e.target.value)}
            required
          >
            <option value="">Tanlang</option>
            {filteredPatients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName} · {formatUzPhoneDisplay(p.phoneE164)}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Xizmat">
          <select
            className="shifo-input"
            value={serviceId}
            onChange={(e) => setServiceId(e.target.value)}
            required
          >
            <option value="">Tanlang</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.durationMinutes} daq + {bufferMinutes} daq tozalash
              </option>
            ))}
          </select>
        </Field>
        {selectedService ? (
          <p className="shifo-field-hint">
            Davomiylik: {selectedService.durationMinutes} daqiqa · Tozalash: {bufferMinutes}{" "}
            daqiqa
          </p>
        ) : null}

        <Field label="Sana">
          <Input
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setStartAt("");
            }}
            required
          />
        </Field>

        <div className="shifo-slot-chips" role="listbox" aria-label="Bo'sh slotlar">
          {slots.length === 0 ? (
            <p className="shifo-muted">Bu kunda bo&apos;sh slot yo&apos;q.</p>
          ) : (
            slots.map((slot) => (
              <button
                key={slot.startAt}
                type="button"
                role="option"
                aria-selected={startAt === slot.startAt}
                className={`shifo-slot-chip${startAt === slot.startAt ? " shifo-slot-chip-active" : ""}`}
                onClick={() => setStartAt(slot.startAt)}
              >
                {formatTashkentTime(slot.startAt)}
              </button>
            ))
          )}
        </div>

        <Field label="Izoh (ixtiyoriy)">
          <Textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>

        <div className="shifo-form-actions">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            Bekor
          </Button>
          <Button type="submit" loading={busy} disabled={!startAt}>
            Saqlash
          </Button>
        </div>
      </form>
    </Modal>
  );
}
