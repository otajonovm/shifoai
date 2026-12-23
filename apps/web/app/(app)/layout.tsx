"use client";

import type { ReactNode } from "react";
import { TelegramSdk } from "../../components/telegram-sdk";
import { AuthProvider } from "../../lib/auth-context";

export default function AuthenticatedLayout({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <TelegramSdk>{children}</TelegramSdk>
    </AuthProvider>
  );
}
