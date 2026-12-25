"use client";

import { FormEvent, useEffect, useState } from "react";
import type { Appointment } from "@shifoai/schemas";
import { Button, Field, Input, Modal, Textarea } from "@shifoai/ui";
import { formatUzs } from "../lib/format";

export function AppointmentCheckout({
  appointment,
  open,
  onClose,
  onSave,
}: {
  appointment: Appointment | null;
  open: boolean;
  onClose: () => void;
  onSave: (input: {
    paidAmountUzs: number;
    debtAmountUzs: number;
    clinicalNote: string | null;
  }) => Promise<void>;
}) {
  const [paid, setPaid] = useState("0");
  const [debt, setDebt] = useState("0");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!appointment) return;
    setPaid(String(appointment.paidAmountUzs ?? 0));
    setDebt(String(appointment.debtAmountUzs ?? 0));
    setNote(appointment.clinicalNote ?? "");
  }, [appointment]);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!appointment) return;
    setBusy(true);
    try {
      await onSave({
        paidAmountUzs: Math.max(0, Math.trunc(Number(paid) || 0)),
        debtAmountUzs: Math.max(0, Math.trunc(Number(debt) || 0)),
        clinicalNote: note.trim() ? note.trim() : null,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} title="Qabulni yakunlash" onClose={onClose}>
      {appointment ? (
        <form className="shifo-stack" onSubmit={(event) => void submit(event)}>
          <p className="shifo-muted">
            {appointment.patientName ?? "Bemor"} · {appointment.serviceName ?? "Xizmat"}
          </p>
          <Field label="To'langan (so'm)">
            <Input
              type="number"
              min={0}
              inputMode="numeric"
              value={paid}
              onChange={(event) => setPaid(event.target.value)}
            />
          </Field>
          <Field label="Qarz (so'm)">
            <Input
              type="number"
              min={0}
              inputMode="numeric"
              value={debt}
              onChange={(event) => setDebt(event.target.value)}
            />
          </Field>
          <Field label="Shifokor izohi">
            <Textarea
              rows={3}
              value={note}
              placeholder="Masalan: 36-tishga plomba qo'yildi"
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          <p className="shifo-muted">
            Jami: {formatUzs((Number(paid) || 0) + (Number(debt) || 0))}
          </p>
          <div className="shifo-modal-actions">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
              Bekor qilish
            </Button>
            <Button type="submit" disabled={busy}>
              Saqlash
            </Button>
          </div>
        </form>
      ) : null}
    </Modal>
  );
}
