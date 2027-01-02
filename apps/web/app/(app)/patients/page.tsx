"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { Plus, Search, Users } from "lucide-react";
import type { Patient, PatientListFilter } from "@shifoai/schemas";
import { Button, Input, Table } from "@shifoai/ui";
import { AppShell } from "../../../components/app-shell";
import { PatientsSkeleton } from "../../../components/skeletons";
import { PatientForm } from "../../../components/patient-form";
import { useToast } from "../../../components/use-toast";
import { useAuth } from "../../../lib/auth-context";
import { formatTashkentDateCompact } from "../../../lib/date-uz";
import { patientInitials } from "../../../lib/patient-greeting";
import { formatUzPhoneDisplay } from "../../../lib/phone-uz";

const FILTERS: Array<{ id: PatientListFilter; label: string }> = [
  { id: "all", label: "Barchasi" },
  { id: "recent", label: "Yangi" },
  { id: "family", label: "Oila a'zolari" },
  { id: "with_notes", label: "Izohli" },
];

function isFamilyBadge(patient: Patient): boolean {
  return Boolean(patient.familyRelation && patient.familyRelation !== "O'zi");
}

function PatientsPageInner() {
  const { api, loading: authLoading, accessToken } = useAuth();
  const { show, toast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const qParam = searchParams.get("q") ?? "";
  const filterParam = (searchParams.get("filter") as PatientListFilter | null) ?? "all";
  const filter: PatientListFilter = FILTERS.some((item) => item.id === filterParam)
    ? filterParam
    : "all";

  const [query, setQuery] = useState(qParam);
  const [items, setItems] = useState<Patient[]>([]);
  const [total, setTotal] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [formOpen, setFormOpen] = useState(false);

  const syncUrl = useCallback(
    (nextQ: string, nextFilter: PatientListFilter) => {
      const params = new URLSearchParams();
      if (nextQ.trim()) params.set("q", nextQ.trim());
      if (nextFilter !== "all") params.set("filter", nextFilter);
      const suffix = params.toString();
      router.replace(suffix ? `/patients?${suffix}` : "/patients");
    },
    [router],
  );

  const reload = useCallback(async (): Promise<void> => {
    const result = await api.listPatients({
      q: qParam,
      filter,
      limit: 50,
    });
    setItems(result.items);
    setTotal(result.total);
    setLoaded(true);
  }, [api, qParam, filter]);

  useEffect(() => {
    setQuery(qParam);
  }, [qParam]);

  useEffect(() => {
    if (authLoading || !accessToken) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        await reload();
      } catch {
        if (!cancelled) {
          show("danger", "Bemorlarni yuklab bo'lmadi.");
          setLoaded(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, accessToken, reload, show]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      if (query === qParam) {
        return;
      }
      syncUrl(query, filter);
    }, 300);
    return () => window.clearTimeout(handle);
  }, [query, qParam, filter, syncUrl]);

  function setFilter(next: PatientListFilter): void {
    syncUrl(query, next);
  }

  const emptySearch = loaded && items.length === 0 && Boolean(qParam.trim());
  const emptyList = loaded && items.length === 0 && !qParam.trim();

  return (
    <AppShell title="Bemorlar">
      {toast}
      <div className="shifo-patients-page">
        <div className="shifo-patients-toolbar">
          <div className="shifo-search shifo-patients-search">
            <Search size={24} strokeWidth={1.75} aria-hidden="true" />
            <Input
              type="search"
              name="patient-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Bemor qidirish: ism yoki telefon"
              aria-label="Bemor qidirish: ism yoki telefon"
            />
          </div>
          <Button
            type="button"
            className="shifo-patients-add"
            onClick={() => setFormOpen(true)}
          >
            <Plus size={20} strokeWidth={2} aria-hidden="true" />
            Yangi bemor
          </Button>
        </div>

        <div className="shifo-filter-chips" role="tablist" aria-label="Filtr">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={filter === item.id}
              className={`shifo-chip${filter === item.id ? " shifo-chip-active" : ""}`}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
              {item.id === "all" && total > 0 ? ` · ${total}` : ""}
            </button>
          ))}
        </div>

        {emptyList ? (
          <div className="shifo-empty-state">
            <span className="shifo-empty-state-icon" aria-hidden="true">
              <Users size={24} strokeWidth={1.75} />
            </span>
            <p>Hozircha bemor yo&apos;q. Birinchi bemorni qo&apos;shing.</p>
            <Button type="button" onClick={() => setFormOpen(true)}>
              + Yangi bemor
            </Button>
          </div>
        ) : null}

        {emptySearch ? (
          <div className="shifo-empty-state">
            <span className="shifo-empty-state-icon" aria-hidden="true">
              <Search size={24} strokeWidth={1.75} />
            </span>
            <p>&quot;{qParam}&quot; bo&apos;yicha bemor topilmadi.</p>
            <Button type="button" variant="secondary" onClick={() => setQuery("")}>
              Qidiruvni tozalash
            </Button>
          </div>
        ) : null}

        {!loaded ? <PatientsSkeleton /> : null}

        {loaded && !emptyList && !emptySearch ? (
          <>
            <div className="shifo-desktop-only">
              <Table headers={["Ism", "Telefon", "Izohlar", "Qo'shilgan", ""]}>
                {items.map((patient) => (
                  <tr key={patient.id}>
                    <td>
                      <div className="shifo-patient-name-cell">
                        <span className="shifo-patient-avatar" aria-hidden="true">
                          {patientInitials(patient.fullName)}
                        </span>
                        <div>
                          <strong>{patient.fullName}</strong>
                          {isFamilyBadge(patient) ? (
                            <span className="shifo-family-badge">{patient.familyRelation}</span>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td>{formatUzPhoneDisplay(patient.phoneE164)}</td>
                    <td>{patient.notesCount}</td>
                    <td>{formatTashkentDateCompact(patient.createdAt)}</td>
                    <td>
                      <Link
                        href={`/patients/${patient.id}`}
                        className="shifo-button shifo-button-secondary shifo-button-sm"
                      >
                        Ochish
                      </Link>
                    </td>
                  </tr>
                ))}
              </Table>
            </div>

            <ul className="shifo-patient-cards shifo-mobile-only">
              {items.map((patient) => (
                <li key={patient.id}>
                  <Link href={`/patients/${patient.id}`} className="shifo-patient-card">
                    <span className="shifo-patient-avatar" aria-hidden="true">
                      {patientInitials(patient.fullName)}
                    </span>
                    <div className="shifo-patient-card-body">
                      <div className="shifo-patient-card-top">
                        <strong>{patient.fullName}</strong>
                        {isFamilyBadge(patient) ? (
                          <span className="shifo-family-badge">{patient.familyRelation}</span>
                        ) : null}
                      </div>
                      <span className="shifo-patient-card-meta">
                        {formatUzPhoneDisplay(patient.phoneE164)}
                      </span>
                      <span className="shifo-patient-card-meta">
                        Izohlar: {patient.notesCount} · {formatTashkentDateCompact(patient.createdAt)}
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>

      <PatientForm
        open={formOpen}
        mode="create"
        onClose={() => setFormOpen(false)}
        onSaved={(patient) => {
          show("success", "Bemor saqlandi.");
          router.push(`/patients/${patient.id}`);
        }}
      />
    </AppShell>
  );
}

export default function PatientsPage() {
  return (
    <Suspense
      fallback={
        <AppShell title="Bemorlar">
          <PatientsSkeleton />
        </AppShell>
      }
    >
      <PatientsPageInner />
    </Suspense>
  );
}
