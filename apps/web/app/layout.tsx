import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@shifoai/ui/theme.css";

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
      <body>
        <a className="shifo-skip" href="#content">
          Asosiy qismga o'tish
        </a>
        {children}
      </body>
    </html>
  );
}
