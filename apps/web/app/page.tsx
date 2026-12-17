import type { Metadata } from "next";
import { ButtonLink, PageShell } from "@shifoai/ui";
import { InfoCard } from "../components/info-card";
import { dashboardCopy } from "../lib/copy";
import { loadDashboardShell } from "../lib/dashboard";

export const metadata: Metadata = {
  title: { absolute: "Shifokor paneli — ShifoAI" },
};

export default function DashboardPage() {
  const shell = loadDashboardShell("dashboard");
  return (
    <PageShell
      product={shell.product}
      eyebrow={dashboardCopy.eyebrow}
      title={dashboardCopy.title}
      lede={dashboardCopy.lede}
      apiConfigured={shell.apiConfigured}
      actions={<ButtonLink href="#qabullar">{dashboardCopy.action}</ButtonLink>}
    >
      <section className="shifo-grid" aria-label={dashboardCopy.sectionsLabel}>
        {dashboardCopy.cards.map((card) => (
          <InfoCard key={card.id} id={card.id} title={card.title} body={card.body} />
        ))}
      </section>
    </PageShell>
  );
}
