import { Card, PageShell } from "@shifoai/ui";

export default function AdminPage() {
  return (
    <PageShell
      product="ShifoAI"
      eyebrow="Super admin"
      title="Platforma boshqaruvi"
      lede="Klinikalar, AI chegarasi va yordam amallari."
      notice="Super admin bemorlarning shaxsiy ma'lumotlari, suhbatlari va qabul yozuvlarini ko'rmaydi."
      apiConfigured
      variant="admin"
    >
      <section className="shifo-grid" aria-label="Boshqaruv bo'limlari">
        <Card>
          <h2>Klinikalar</h2>
          <p>Hozircha klinika yo'q. Bu ro'yxatda bemor ma'lumoti bo'lmaydi.</p>
        </Card>
        <Card>
          <h2>AI chegarasi</h2>
          <p>Har bir klinika uchun AI yoqish yoki o'chirish va kunlik limit shu yerda turadi.</p>
        </Card>
        <Card>
          <h2>Yordam jurnali</h2>
          <p>Yordam amallari audit jurnaliga support sifatida yoziladi.</p>
        </Card>
      </section>
    </PageShell>
  );
}
