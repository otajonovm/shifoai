"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { CalendarDays, MessageCircle, Search } from "lucide-react";
import { Card, Input } from "@shifoai/ui";
import { AppShell } from "../../components/app-shell";
import { formatTashkentDateShort } from "../../lib/date-uz";
import { greetingName } from "../../lib/patient-greeting";
import { useAuth } from "../../lib/auth-context";

const KPIS = [
  { label: "Bugungi qabullar", value: 0, helper: "bugun rejalashtirilgan", desktopOnly: false },
  { label: "AI javob berdi", value: 0, helper: "bugun", desktopOnly: false },
  { label: "Qaytgan bemorlar", value: 0, helper: "shu hafta", desktopOnly: false },
  { label: "Kelmadi", value: 0, helper: "bugun", desktopOnly: false },
  { label: "Uzatilgan", value: 0, helper: "sizni kutmoqda", desktopOnly: true },
] as const;

export default function TodayPage() {
  const { user } = useAuth();
  const router = useRouter();
  const name = user ? greetingName(user.fullName) : "";
  const [homeQuery, setHomeQuery] = useState("");

  function onSearchSubmit(event: FormEvent): void {
    event.preventDefault();
    const q = homeQuery.trim();
    router.push(q ? `/patients?q=${encodeURIComponent(q)}` : "/patients");
  }

  return (
    <AppShell title="Bosh sahifa">
      <div className="shifo-stack">
        <div className="shifo-mobile-only">
          <form className="shifo-search" onSubmit={onSearchSubmit}>
            <Search size={24} strokeWidth={1.75} aria-hidden="true" />
            <Input
              type="search"
              name="patient-search"
              value={homeQuery}
              onChange={(event) => setHomeQuery(event.target.value)}
              placeholder="Bemor qidirish: ism yoki telefon"
              aria-label="Bemor qidirish"
            />
          </form>
        </div>

        <div className="shifo-page-head">
          <h2>{name ? `Xayrli kun, ${name}` : "Xayrli kun"}</h2>
          <p>{formatTashkentDateShort()}</p>
        </div>
      </div>

      <section className="shifo-kpis" aria-label="Tezkor ko'rsatkichlar">
        {KPIS.map((kpi) => (
          <Card
            key={kpi.label}
            className={`shifo-kpi${kpi.desktopOnly ? " shifo-kpi-desktop-only" : ""}`}
          >
            <span className="shifo-kpi-label">{kpi.label}</span>
            <strong>{kpi.value}</strong>
            <span className="shifo-kpi-helper">{kpi.helper}</span>
          </Card>
        ))}
      </section>

      <div className="shifo-home-grid">
        <Card aria-labelledby="today-appointments">
          <div className="shifo-card-head">
            <h2 id="today-appointments">Bugungi qabullar</h2>
            <Link href="/calendar" className="shifo-button shifo-button-secondary">
              Kalendar
            </Link>
          </div>
          <div className="shifo-empty-state">
            <span className="shifo-empty-state-icon" aria-hidden="true">
              <CalendarDays size={24} strokeWidth={1.75} />
            </span>
            <p>Hozircha bugungi qabul yo&apos;q. Kalendardan yangi yozuv qo&apos;shing.</p>
          </div>
        </Card>

        <div className="shifo-home-side">
          <Card aria-labelledby="waiting-for-you">
            <div className="shifo-card-head">
              <h2 id="waiting-for-you">Sizni kutmoqda</h2>
            </div>
            <div className="shifo-empty-state">
              <span className="shifo-empty-state-icon" aria-hidden="true">
                <MessageCircle size={24} strokeWidth={1.75} />
              </span>
              <p>Hozircha sizga uzatilgan chat yo&apos;q.</p>
            </div>
            <Link
              href="/chats"
              className="shifo-button shifo-button-primary shifo-button-block"
            >
              Chatlarni ochish
            </Link>
          </Card>

          <Card className="shifo-warning-card" aria-labelledby="reminder-warning">
            <h3 id="reminder-warning">Eslatma yetmaydi</h3>
            <p>
              Eslatma olishni bosmagan bemorlar bo&apos;lsa, ertangi qabul haqida ularga
              o&apos;zingiz yozing.
            </p>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
