import { Card, PageShell } from "@shifoai/ui";

export default function MiniAppPage() {
  return (
    <PageShell
      product="ShifoAI"
      eyebrow="Telegram mini-ilova"
      title="Shifokor ilovasi"
      lede="Kabinetning Telegramdagi ko'rinishi. Hisobni ulash, bemorlar va qabullar shu yerda ochiladi."
      apiConfigured
      variant="miniapp"
    >
      <section className="shifo-grid" aria-label="Keyingi qadamlar">
        <Card>
          <h2>Hisobni ulash</h2>
          <p>Veb-kabinetdan olingan bir martalik kod orqali Telegram hisobi ulanadi.</p>
        </Card>
        <Card>
          <h2>Bemorlar</h2>
          <p>Ulangan hisobdagi bemorlar ro'yxati shu yerda turadi.</p>
        </Card>
        <Card>
          <h2>Qabullar</h2>
          <p>Kun tartibi mini-ilovada ochiladi.</p>
        </Card>
      </section>
    </PageShell>
  );
}
