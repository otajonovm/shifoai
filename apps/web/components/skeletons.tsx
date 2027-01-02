import { Card, Skeleton } from "@shifoai/ui";

export function TodaySkeleton() {
  return (
    <div className="shifo-stack" aria-hidden="true">
      <div className="shifo-skel-kpis">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="shifo-skel-card">
            <Skeleton style={{ width: "58%", height: 12 }} />
            <Skeleton style={{ width: "36%", height: 28 }} />
            <Skeleton style={{ width: "48%", height: 10 }} />
          </div>
        ))}
      </div>
      <div className="shifo-home-grid">
        <Card>
          <div className="shifo-skel-stack">
            <Skeleton style={{ width: "42%", height: 18 }} />
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="shifo-skel-row">
                <Skeleton style={{ width: 48, height: 28 }} />
                <div className="shifo-skel-stack">
                  <Skeleton style={{ width: "62%", height: 14 }} />
                  <Skeleton style={{ width: "40%", height: 12 }} />
                </div>
                <Skeleton style={{ width: 64, height: 24, borderRadius: 999 }} />
              </div>
            ))}
          </div>
        </Card>
        <div className="shifo-home-side">
          <Card>
            <div className="shifo-skel-stack">
              <Skeleton style={{ width: "50%", height: 18 }} />
              <Skeleton style={{ width: "100%", height: 56 }} />
              <Skeleton style={{ width: "100%", height: 56 }} />
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

export function CalendarSkeleton() {
  return (
    <div className="shifo-week-grid" style={{ ["--days" as string]: 7 }} aria-hidden="true">
      <div className="shifo-week-hours">
        <div className="shifo-week-corner" />
        {Array.from({ length: 9 }, (_, index) => (
          <div key={index} className="shifo-week-hour">
            <Skeleton style={{ width: 28, height: 10 }} />
          </div>
        ))}
      </div>
      {Array.from({ length: 7 }, (_, day) => (
        <div key={day} className="shifo-week-col">
          <div className="shifo-week-col-head">
            <Skeleton style={{ width: 36, height: 12 }} />
          </div>
          <div className="shifo-week-col-body">
            {Array.from({ length: 9 }, (_, hour) => (
              <div key={hour} className="shifo-week-cell" />
            ))}
            <Skeleton
              style={{
                position: "absolute",
                top: 48 + day * 18,
                left: 6,
                right: 6,
                height: 36,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export function PatientsSkeleton() {
  return (
    <div className="shifo-skel-stack" aria-hidden="true">
      <div className="shifo-desktop-only">
        <div className="shifo-table-wrap">
          <table className="shifo-table">
            <thead>
              <tr>
                <th>Ism</th>
                <th>Telefon</th>
                <th>Izohlar</th>
                <th>Qo&apos;shilgan</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 6 }, (_, index) => (
                <tr key={index}>
                  <td>
                    <div className="shifo-patient-name-cell">
                      <Skeleton className="shifo-skeleton-circle" style={{ width: 40, height: 40 }} />
                      <Skeleton style={{ width: 140, height: 14 }} />
                    </div>
                  </td>
                  <td>
                    <Skeleton style={{ width: 110, height: 12 }} />
                  </td>
                  <td>
                    <Skeleton style={{ width: 24, height: 12 }} />
                  </td>
                  <td>
                    <Skeleton style={{ width: 72, height: 12 }} />
                  </td>
                  <td>
                    <Skeleton style={{ width: 64, height: 32 }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <ul className="shifo-patient-cards shifo-mobile-only">
        {Array.from({ length: 5 }, (_, index) => (
          <li key={index} className="shifo-patient-card">
            <Skeleton className="shifo-skeleton-circle" style={{ width: 40, height: 40 }} />
            <div className="shifo-patient-card-body">
              <Skeleton style={{ width: "70%", height: 14 }} />
              <Skeleton style={{ width: "50%", height: 12 }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PatientDetailSkeleton() {
  return (
    <div className="shifo-patient-detail" aria-hidden="true">
      <Skeleton style={{ width: 120, height: 20 }} />
      <div className="shifo-patient-hero">
        <Skeleton className="shifo-skeleton-circle" style={{ width: 56, height: 56 }} />
        <div className="shifo-skel-stack" style={{ flex: 1 }}>
          <Skeleton style={{ width: "46%", height: 24 }} />
          <Skeleton style={{ width: "32%", height: 14 }} />
        </div>
      </div>
      <div className="shifo-detail-block">
        <div className="shifo-skel-stack">
          <Skeleton style={{ width: "100%", height: 16 }} />
          <Skeleton style={{ width: "88%", height: 16 }} />
          <Skeleton style={{ width: "72%", height: 16 }} />
        </div>
      </div>
    </div>
  );
}

export function ChatsSkeleton() {
  return (
    <ul className="shifo-chats-list" aria-hidden="true">
      {Array.from({ length: 7 }, (_, index) => (
        <li key={index} className="shifo-chat-row">
          <div className="shifo-chat-row-top">
            <Skeleton style={{ width: "48%", height: 14 }} />
            <Skeleton style={{ width: 36, height: 10 }} />
          </div>
          <Skeleton style={{ width: "82%", height: 12 }} />
          <Skeleton style={{ width: 72, height: 20, borderRadius: 999 }} />
        </li>
      ))}
    </ul>
  );
}

export function ReportsSkeleton() {
  return (
    <div className="shifo-stack" aria-hidden="true">
      <section className="shifo-kpis shifo-report-kpis">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="shifo-skel-card">
            <Skeleton style={{ width: "54%", height: 12 }} />
            <Skeleton style={{ width: "40%", height: 28 }} />
            <Skeleton style={{ width: "46%", height: 10 }} />
          </div>
        ))}
      </section>
      <Card>
        <div className="shifo-skel-stack">
          <Skeleton style={{ width: 140, height: 18 }} />
          <div className="shifo-report-bars">
            {Array.from({ length: 8 }, (_, index) => (
              <Skeleton key={index} style={{ width: 28, height: 40 + (index % 4) * 18 }} />
            ))}
          </div>
        </div>
      </Card>
    </div>
  );
}

export function SettingsFormSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="shifo-skel-stack" aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="shifo-skel-stack">
          <Skeleton style={{ width: "34%", height: 12 }} />
          <Skeleton style={{ width: "100%", height: 48 }} />
        </div>
      ))}
      <Skeleton style={{ width: 120, height: 48 }} />
    </div>
  );
}

export function SettingsListSkeleton() {
  return (
    <ul className="shifo-service-list" aria-hidden="true">
      {Array.from({ length: 5 }, (_, index) => (
        <li key={index} className="shifo-service-row">
          <div className="shifo-service-text">
            <Skeleton style={{ width: "46%", height: 14 }} />
            <Skeleton style={{ width: "28%", height: 12 }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function HoursSkeleton() {
  return (
    <div className="shifo-stack" aria-hidden="true">
      {Array.from({ length: 7 }, (_, index) => (
        <div key={index} className="shifo-hours-day">
          <div className="shifo-hours-day-head">
            <Skeleton style={{ width: 110, height: 16 }} />
            <Skeleton style={{ width: 52, height: 32, borderRadius: 999 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function AdminClinicsSkeleton() {
  return (
    <div className="shifo-skel-stack" aria-hidden="true">
      <section className="admin-kpis">
        {Array.from({ length: 4 }, (_, index) => (
          <article key={index} className="admin-kpi">
            <Skeleton style={{ width: "50%", height: 12 }} />
            <Skeleton style={{ width: "36%", height: 28, marginTop: 16 }} />
            <Skeleton style={{ width: "42%", height: 10, marginTop: 8 }} />
          </article>
        ))}
      </section>
      <section className="admin-card">
        <div className="shifo-skel-stack" style={{ padding: 20 }}>
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} style={{ width: "100%", height: 36 }} />
          ))}
        </div>
      </section>
    </div>
  );
}

export function AdminDetailSkeleton() {
  return (
    <div className="admin-detail-grid" aria-hidden="true">
      <div className="admin-stack">
        <section className="admin-panel">
          <Skeleton style={{ width: "40%", height: 18 }} />
          <Skeleton style={{ width: "100%", height: 48 }} />
          <Skeleton style={{ width: "100%", height: 48 }} />
          <Skeleton style={{ width: 180, height: 48 }} />
        </section>
      </div>
      <section className="admin-panel">
        <Skeleton style={{ width: "46%", height: 18 }} />
        <Skeleton style={{ width: "100%", height: 72 }} />
        <Skeleton style={{ width: "100%", height: 48 }} />
        <Skeleton style={{ width: "100%", height: 48 }} />
      </section>
    </div>
  );
}

export function AdminSystemSkeleton() {
  return (
    <div className="shifo-skel-stack" aria-hidden="true">
      <section className="admin-health">
        {Array.from({ length: 3 }, (_, index) => (
          <article key={index} className="admin-kpi">
            <Skeleton style={{ width: "48%", height: 12 }} />
            <Skeleton style={{ width: "58%", height: 24, marginTop: 16 }} />
            <Skeleton style={{ width: "36%", height: 10, marginTop: 8 }} />
          </article>
        ))}
      </section>
      <section className="admin-card">
        <div className="shifo-skel-stack" style={{ padding: 20 }}>
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} style={{ width: "100%", height: 32 }} />
          ))}
        </div>
      </section>
    </div>
  );
}
