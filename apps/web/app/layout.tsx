import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Plus_Jakarta_Sans } from "next/font/google";
import "@shifoai/ui/theme.css";

const sans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "ShifoAI",
    template: "%s — ShifoAI",
  },
  description: "Klinikalar uchun AI administrator va yengil CRM",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="uz">
      <body className={sans.variable} style={{ fontFamily: "var(--font-sans)" }}>
        <a className="shifo-skip" href="#content">
          Asosiy qismga o'tish
        </a>
        {children}
      </body>
    </html>
  );
}
