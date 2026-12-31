import type { Metadata } from "next";
import Link from "next/link";
import { BrandLogo } from "../../components/brand-logo";

export const metadata: Metadata = {
  title: "Pilot maxfiylik shartlari",
  description: "ShifoAI pilotida qayta ishlanadigan ma'lumotlar haqida qisqa ma'lumot.",
  robots: { index: true, follow: true },
};

export default function PrivacyPage() {
  return (
    <div className="shifo-login-page">
      <article className="shifo-privacy-card">
        <BrandLogo markSize={56} className="shifo-login-brand" />
        <p className="shifo-privacy-kicker">Pilot shartlari</p>
        <h1>Maxfiylik va ma'lumotlar</h1>
        <p>
          Bu sahifa ShifoAI pilot sinovi uchun. Yakka stomatolog kabinetlari 5–7 ta shifokor
          akkaunti bilan tizimni sinab ko'radi.
        </p>
        <h2>Qanday ma'lumotlar qayta ishlanadi</h2>
        <ul>
          <li>Shifokor kabineti: ism, login (email yoki telefon), klinika sozlamalari.</li>
          <li>Bemorlar: ism, telefon, qabul vaqti va xizmat.</li>
          <li>Chatlar: Telegram Business yoki Instagram orqali kelgan xabarlar.</li>
        </ul>
        <h2>Sun'iy intellekt</h2>
        <p>
          Bemor xabarlari Google Gemini orqali qayta ishlanadi. Modelga yuborishdan oldin telefon,
          email va boshqa shaxsiy ma'lumotlar maskalanadi. AI faqat bo'sh slotlarga yozadi va
          shifokorga uzatishi mumkin.
        </p>
        <h2>Saqlash muddati</h2>
        <p>
          Pilot davomida ma'lumotlar klinika ishi uchun saqlanadi. Pilot tugagach, yozuvlar
          shifokor so'roviga ko'ra o'chiriladi yoki eksport qilinadi.
        </p>
        <h2>Aloqa</h2>
        <p>
          Savollar uchun: <a href="mailto:pilot@shifoai.uz">pilot@shifoai.uz</a>
        </p>
        <p>
          <Link href="/login">Kabinetga kirish</Link>
        </p>
      </article>
    </div>
  );
}
