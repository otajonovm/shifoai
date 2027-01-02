"use client";

import { Suspense, type ReactNode } from "react";
import { PageLoader } from "@shifoai/ui";
import { TelegramSdk } from "../../components/telegram-sdk";
import { AuthProvider } from "../../lib/auth-context";

export default function LoginLayout({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <TelegramSdk>
        <Suspense fallback={<PageLoader />}>{children}</Suspense>
      </TelegramSdk>
    </AuthProvider>
  );
}
