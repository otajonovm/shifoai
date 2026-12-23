"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { loadTelegramWebApp } from "../lib/telegram-webapp";

const TAB_ROOTS = new Set(["/", "/chats", "/patients", "/settings"]);

export function TelegramSdk({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [telegram, setTelegram] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadTelegramWebApp().then((webApp) => {
      if (!cancelled && webApp?.initData) setTelegram(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!telegram) return;
    const webApp = window.Telegram?.WebApp;
    if (!webApp) return;
    const nested = !TAB_ROOTS.has(pathname);
    const onBack = () => router.back();
    if (nested) {
      webApp.BackButton.show();
      webApp.BackButton.onClick(onBack);
    } else {
      webApp.BackButton.hide();
    }
    return () => {
      webApp.BackButton.offClick(onBack);
    };
  }, [telegram, pathname, router]);

  return children;
}

export function useIsTelegramWebApp(): boolean {
  const [telegram, setTelegram] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void loadTelegramWebApp().then((webApp) => {
      if (!cancelled) setTelegram(Boolean(webApp?.initData));
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return telegram;
}
