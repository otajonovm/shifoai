"use client";

import { Card } from "@shifoai/ui";
import { AppShell } from "../../components/app-shell";

function todayLabel(): string {
  return new Intl.DateTimeFormat("uz-Latn", {
    timeZone: "Asia/Tashkent",
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date());
}

export default function TodayPage() {
  return (
    <AppShell title="Bugun">
      <p style={{ marginTop: 0, color: "var(--shifo-muted)" }}>{todayLabel()} · Toshkent vaqti</p>
      <section className="shifo-grid" aria-label="Tezkor ko'rsatkichlar">
        <Card className="shifo-kpi">
          <span>Bugungi qabullar</span>
          <strong>0</strong>
        </Card>
        <Card className="shifo-kpi">
          <span>Kutilayotgan bemorlar</span>
          <strong>0</strong>
        </Card>
        <Card className="shifo-kpi">
          <span>Yangi suhbatlar</span>
          <strong>0</strong>
        </Card>
      </section>
      <div className="shifo-empty" style={{ marginTop: 20 }}>
        Hozircha bugungi qabul yo'q. Kalendar yoki suhbatlardan yangi yozuv qo'shing.
      </div>
    </AppShell>
  );
}
