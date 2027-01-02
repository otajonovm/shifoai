"use client";

import { Suspense, type ReactNode } from "react";
import { TelegramSdk } from "../../components/telegram-sdk";
import { AuthProvider } from "../../lib/auth-context";

export default function LoginLayout({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <TelegramSdk>
        <Suspense fallback={<div className="shifo-login-page">Yuklanmoqda…</div>}>{children}</Suspense>
      </TelegramSdk>
    </AuthProvider>
  );
}
