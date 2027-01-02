"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { ArrowLeft, CalendarDays, Plus, Trash2, Users } from "lucide-react";
import type { Appointment, PatientDetail } from "@shifoai/schemas";
import { UI_STATUS_LABEL } from "@shifoai/schemas";
import { Badge, Button, Field, Textarea } from "@shifoai/ui";
import { ApiError } from "@shifoai/api-client";
import { AppShell } from "../../../../components/app-shell";
import { PatientDetailSkeleton } from "../../../../components/skeletons";
import { AppointmentCheckout } from "../../../../components/appointment-checkout";
import { AppointmentForm } from "../../../../components/appointment-form";
import { PatientForm } from "../../../../components/patient-form";
import { useToast } from "../../../../components/use-toast";
import { useAuth } from "../../../../lib/auth-context";
import { formatTashkentTime } from "../../../../lib/appointment-time";
import { formatTashkentDateCompact } from "../../../../lib/date-uz";
import { patientInitials } from "../../../../lib/patient-greeting";
import { formatUzPhoneDisplay } from "../../../../lib/phone-uz";
import { formatUzs } from "../../../../lib/format";

type TabId = "asosiy" | "tashriflar" | "izohlar";

const TABS: Array<{ id: TabId; label: string }> = [
  { id: "asosiy", label: "Asosiy" },
  { id: "tashriflar", label: "Tashriflar" },
  { id: "izohlar", label: "Izohlar" },
];

export default function PatientDetailPage() {
  const params = useParams<{ id: string }>();
  const patientId = params.id;
  const { api, loading: authLoading, accessToken } = useAuth();
  const { show, toast } = useToast();
  const router = useRouter();
  const [detail, setDetail] = useState<PatientDetail | null>(null);
  const [visits, setVisits] = useState<Appointment[]>([]);
  const [tab, setTab] = useState<TabId>("asosiy");
  const [editOpen, setEditOpen] = useState(false);
  const [apptOpen, setApptOpen] = useState(false);
  const [noteBody, setNoteBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkout, setCheckout] = useState<Appointment | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    setDetail(await api.getPatient(patientId));
  }, [api, patientId]);

  const reloadVisits = useCallback(async (): Promise<void> => {
    const result = await api.listAppointments({ patientId });
    setVisits(result.items);
  }, [api, patientId]);

  useEffect(() => {
    if (authLoading || !accessToken) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        await reload();
        await reloadVisits();
      } catch (err) {
        if (!cancelled) {
          show(
            "danger",
            err instanceof ApiError && err.status === 404
              ? "Bemor topilmadi."
              : "Bemorni yuklab bo'lmadi.",
          );
          router.replace("/patients");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, accessToken, reload, reloadVisits, show, router]);

  async function addNote(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!noteBody.trim()) {
      return;
    }
    setBusy(true);
    try {
      await api.addPatientNote(patientId, { body: noteBody.trim() });
      setNoteBody("");
      await reload();
      show("success", "Izoh qo'shildi.");
    } catch {
      show("danger", "Izohni saqlab bo'lmadi.");
    } finally {
      setBusy(false);
    }
  }

  async function removeNote(noteId: string): Promise<void> {
    setBusy(true);
    try {
      await api.deletePatientNote(patientId, noteId);
      await reload();
      show("success", "Izoh o'chirildi.");
    } catch {
      show("danger", "Izohni o'chirib bo'lmadi.");
    } finally {
      setBusy(false);
    }
  }

  if (!detail) {
    return (
      <AppShell title="Bemor kartasi">
        {toast}
        <PatientDetailSkeleton />
      </AppShell>
    );
  }

  return (
    <AppShell title="Bemor kartasi">
      {toast}
      <div className="shifo-patient-detail">
        <Link href="/patients" className="shifo-back">
          <ArrowLeft size={20} strokeWidth={2} aria-hidden="true" />
          Bemorlar
        </Link>

        <header className="shifo-patient-hero">
          <span className="shifo-patient-avatar shifo-patient-avatar-lg" aria-hidden="true">
            {patientInitials(detail.fullName)}
          </span>
          <div className="shifo-patient-hero-text">
            <h2>{detail.fullName}</h2>
            {detail.phoneE164 ? (
              <a className="shifo-patient-phone-link" href={`tel:${detail.phoneE164}`}>
                {formatUzPhoneDisplay(detail.phoneE164)}
              </a>
            ) : (
              <span className="shifo-muted">Telefon yo&apos;q</span>
            )}
          </div>
          <Button type="button" variant="secondary" onClick={() => setEditOpen(true)}>
            Tahrirlash
          </Button>
        </header>

        <div className="shifo-tabs" role="tablist" aria-label="Bemor bo'limlari">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={`shifo-tab${tab === item.id ? " shifo-tab-active" : ""}`}
              onClick={() => setTab(item.id)}
            >
              {item.label}
              {item.id === "izohlar" && detail.notes.length > 0
                ? ` (${detail.notes.length})`
                : ""}
            </button>
          ))}
        </div>

        {tab === "asosiy" ? (
          <div className="shifo-stack">
            <section className="shifo-detail-block" aria-labelledby="personal-heading">
              <h3 id="personal-heading">Shaxsiy ma&apos;lumotlar</h3>
              <dl className="shifo-detail-dl">
                <div>
                  <dt>Telefon</dt>
                  <dd>
                    {detail.phoneE164 ? (
                      <a href={`tel:${detail.phoneE164}`}>
                        {formatUzPhoneDisplay(detail.phoneE164)}
                      </a>
                    ) : (
                      "—"
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Tug&apos;ilgan yil</dt>
                  <dd>{detail.birthYear ?? "—"}</dd>
                </div>
                <div>
                  <dt>Jins</dt>
                  <dd>
                    {detail.gender === "male"
                      ? "Erkak"
                      : detail.gender === "female"
                        ? "Ayol"
                        : detail.gender === "other"
                          ? "Boshqa"
                          : "—"}
                  </dd>
                </div>
                <div>
                  <dt>Qarindoshlik</dt>
                  <dd>{detail.familyRelation ?? "—"}</dd>
                </div>
                <div>
                  <dt>Qo&apos;shilgan</dt>
                  <dd>{formatTashkentDateCompact(detail.createdAt)}</dd>
                </div>
              </dl>
            </section>

            {(detail.allergies || detail.medicalNotes) && (
              <section className="shifo-detail-block" aria-labelledby="medical-heading">
                <h3 id="medical-heading">Allergiya / tibbiy eslatma</h3>
                {detail.allergies ? (
                  <p className="shifo-allergy-banner">
                    <strong>Allergiya:</strong> {detail.allergies}
                  </p>
                ) : null}
                {detail.medicalNotes ? <p>{detail.medicalNotes}</p> : null}
              </section>
            )}

            <section className="shifo-detail-block" aria-labelledby="family-heading">
              <h3 id="family-heading">Oila a&apos;zolari</h3>
              {detail.familyMembers.length === 0 ? (
                <div className="shifo-empty-state shifo-empty-state-compact">
                  <span className="shifo-empty-state-icon" aria-hidden="true">
                    <Users size={24} strokeWidth={1.75} />
                  </span>
                  <p>Shu raqamda boshqa oila a&apos;zosi yo&apos;q.</p>
                </div>
              ) : (
                <ul className="shifo-family-list">
                  {detail.familyMembers.map((member) => (
                    <li key={member.id}>
                      <Link href={`/patients/${member.id}`} className="shifo-family-row">
                        <span className="shifo-patient-avatar" aria-hidden="true">
                          {patientInitials(member.fullName)}
                        </span>
                        <span className="shifo-family-row-text">
                          <strong>{member.fullName}</strong>
                          <span>{member.familyRelation ?? "Oila a'zosi"}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        ) : null}

        {tab === "tashriflar" ? (
          <div className="shifo-stack">
            <div className="shifo-card-head">
              <h3>Tashriflar</h3>
              <Button type="button" className="shifo-button-sm" onClick={() => setApptOpen(true)}>
                <Plus size={16} aria-hidden="true" />
                Yangi qabul
              </Button>
            </div>
            {visits.length === 0 ? (
              <div className="shifo-empty-state">
                <span className="shifo-empty-state-icon" aria-hidden="true">
                  <CalendarDays size={24} strokeWidth={1.75} />
                </span>
                <p>Bu bemorda hali tashrif yo&apos;q.</p>
              </div>
            ) : (
              <ul className="shifo-visit-list">
                {visits.map((visit) => (
                  <li key={visit.id} className="shifo-visit-row">
                    <div>
                      <strong>
                        {formatTashkentDateCompact(visit.startAt)} ·{" "}
                        {formatTashkentTime(visit.startAt)}
                      </strong>
                      <span className="shifo-muted">{visit.serviceName ?? "Xizmat"}</span>
                      <span className="shifo-visit-money">
                        To&apos;langan {formatUzs(visit.paidAmountUzs ?? 0)}
                        {(visit.debtAmountUzs ?? 0) > 0
                          ? ` · Qarz ${formatUzs(visit.debtAmountUzs)}`
                          : ""}
                      </span>
                      {visit.clinicalNote ? (
                        <span className="shifo-muted">Shifokor izohi: {visit.clinicalNote}</span>
                      ) : null}
                    </div>
                    <div className="shifo-stack">
                      <Badge tone={visit.status}>{UI_STATUS_LABEL[visit.status]}</Badge>
                      {visit.status !== "bekor" ? (
                        <Button
                          type="button"
                          variant="secondary"
                          className="shifo-button-sm"
                          onClick={() => setCheckout(visit)}
                        >
                          To&apos;lov
                        </Button>
                      ) : null}
                      {(visit.debtAmountUzs ?? 0) > 0 ? (
                        <Button
                          type="button"
                          className="shifo-button-sm"
                          onClick={() => {
                            void (async () => {
                              try {
                                await api.settleAppointmentDebt(visit.id);
                                await reloadVisits();
                                show("success", "Qarz to'landi.");
                              } catch {
                                show("danger", "Qarzni yopib bo'lmadi.");
                              }
                            })();
                          }}
                        >
                          To&apos;landi
                        </Button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        {tab === "izohlar" ? (
          <div className="shifo-stack">
            <form className="shifo-note-form" onSubmit={(event) => void addNote(event)}>
              <Field label="Yangi izoh">
                <Textarea
                  value={noteBody}
                  rows={3}
                  placeholder="Shifokor izohini yozing…"
                  onChange={(event) => setNoteBody(event.target.value)}
                />
              </Field>
              <Button type="submit" loading={busy} disabled={!noteBody.trim()}>
                Izoh qo&apos;shish
              </Button>
            </form>

            {detail.notes.length === 0 ? (
              <p className="shifo-muted">Hozircha izoh yo&apos;q.</p>
            ) : (
              <ul className="shifo-notes-list">
                {detail.notes.map((note) => (
                  <li key={note.id} className="shifo-note-item">
                    <div className="shifo-note-meta">
                      <strong>{note.authorName}</strong>
                      <span>{formatTashkentDateCompact(note.createdAt)}</span>
                    </div>
                    <p>{note.body}</p>
                    <button
                      type="button"
                      className="shifo-icon-button"
                      aria-label="Izohni o'chirish"
                      disabled={busy}
                      onClick={() => void removeNote(note.id)}
                    >
                      <Trash2 size={18} strokeWidth={1.75} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </div>

      <PatientForm
        open={editOpen}
        mode="edit"
        patient={detail}
        onClose={() => setEditOpen(false)}
        onSaved={async () => {
          show("success", "Bemor yangilandi.");
          await reload();
        }}
      />
      <AppointmentForm
        open={apptOpen}
        initialPatientId={detail.id}
        onClose={() => setApptOpen(false)}
        onSaved={async () => {
          show("success", "Qabul qo‘shildi.");
          await reloadVisits();
        }}
      />
      <AppointmentCheckout
        appointment={checkout}
        open={Boolean(checkout)}
        onClose={() => setCheckout(null)}
        onSave={async (input) => {
          if (!checkout) return;
          try {
            await api.checkoutAppointment(checkout.id, {
              ...input,
              complete: checkout.status !== "keldi",
            });
            await reloadVisits();
            show("success", "To'lov saqlandi.");
          } catch {
            show("danger", "To'lovni saqlab bo'lmadi.");
            throw new Error("checkout failed");
          }
        }}
      />
    </AppShell>
  );
}
