import { PageShell } from "@shifoai/ui";
import { InfoCard } from "../../components/info-card";
import { adminCopy } from "../../lib/copy";
import { loadDashboardShell } from "../../lib/dashboard";

export default function AdminPage() {
  const shell = loadDashboardShell("admin");
  return (
    <PageShell
      product={shell.product}
      eyebrow={adminCopy.eyebrow}
      title={adminCopy.title}
      lede={adminCopy.lede}
      notice={adminCopy.notice}
      apiConfigured={shell.apiConfigured}
      variant="admin"
    >
      <section className="shifo-grid" aria-label={adminCopy.sectionsLabel}>
        {adminCopy.cards.map((card) => (
          <InfoCard key={card.id} id={card.id} title={card.title} body={card.body} />
        ))}
      </section>
    </PageShell>
  );
}
