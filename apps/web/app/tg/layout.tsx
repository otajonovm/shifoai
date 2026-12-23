import type { Metadata } from "next";
import Script from "next/script";
import type { ReactNode } from "react";
import "./tg.css";

export const metadata: Metadata = {
  title: "Mini-ilova",
};

export default function MiniAppLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />
      {children}
    </>
  );
}
