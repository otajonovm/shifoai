"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Button } from "@shifoai/ui";
import { useAuth } from "../lib/auth-context";

const NAV = [
  { href: "/", label: "Bugun" },
  { href: "/calendar", label: "Kalendar" },
  { href: "/patients", label: "Bemorlar" },
  { href: "/chats", label: "Suhbatlar" },
  { href: "/settings", label: "Sozlamalar" },
] as const;

export function AppShell({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAuth();

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="shifo-login-page">
        <p>Yuklanmoqda…</p>
      </div>
    );
  }

  return (
    <div className="shifo-app">
      <aside className="shifo-sidebar">
        <div className="shifo-brand">
          <span className="shifo-mark" aria-hidden="true" />
          <p className="shifo-wordmark">ShifoAI</p>
        </div>
        <nav className="shifo-nav" aria-label="Asosiy menyu">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={pathname === item.href ? "page" : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="shifo-sidebar-footer">
          <div>
            <strong>{user.fullName}</strong>
            <p style={{ margin: "4px 0 0", color: "var(--shifo-muted)", fontSize: "0.9rem" }}>
              {user.email ?? user.phoneE164 ?? "Shifokor"}
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            onClick={async () => {
              await logout();
              router.replace("/login");
            }}
          >
            Chiqish
          </Button>
        </div>
      </aside>
      <div className="shifo-main-column">
        <header className="shifo-topbar">
          <h1>{title}</h1>
          <span style={{ color: "var(--shifo-muted)" }}>Shifokor paneli</span>
        </header>
        <main id="content" className="shifo-content">
          {children}
        </main>
      </div>
      <nav className="shifo-bottom-nav" aria-label="Mobil menyu">
        {NAV.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={pathname === item.href ? "page" : undefined}
          >
            {item.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
