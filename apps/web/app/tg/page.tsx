import { PageShell } from "@shifoai/ui";
import { InfoCard } from "../../components/info-card";
import { miniAppCopy } from "../../lib/copy";
import { loadDashboardShell } from "../../lib/dashboard";

export default function MiniAppPage() {
  const shell = loadDashboardShell("miniapp");
  return (
    <PageShell
      product={shell.product}
      eyebrow={miniAppCopy.eyebrow}
      title={miniAppCopy.title}
      lede={miniAppCopy.lede}
      apiConfigured={shell.apiConfigured}
      variant="miniapp"
    >
      <section className="shifo-grid" aria-label={miniAppCopy.sectionsLabel}>
        {miniAppCopy.cards.map((card) => (
          <InfoCard key={card.id} id={card.id} title={card.title} body={card.body} />
        ))}
      </section>
    </PageShell>
  );
}
