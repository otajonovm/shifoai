"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  Bell,
  CalendarDays,
  Home,
  MessageCircle,
  MoreHorizontal,
  Repeat2,
  Settings,
  ChartColumn,
  Users,
  type LucideIcon,
} from "lucide-react";
import { PageLoader } from "@shifoai/ui";
import { useAuth } from "../lib/auth-context";
import { BrandLogo, BrandMark } from "./brand-logo";

interface NavEntry {
  href: string;
  label: string;
  icon: LucideIcon;
}

const SIDEBAR_NAV: NavEntry[] = [
  { href: "/", label: "Bugun", icon: Home },
  { href: "/calendar", label: "Kalendar", icon: CalendarDays },
  { href: "/patients", label: "Bemorlar", icon: Users },
  { href: "/chats", label: "Chatlar", icon: MessageCircle },
  { href: "/reports", label: "Hisobotlar", icon: ChartColumn },
  { href: "/recall", label: "Recall", icon: Repeat2 },
  { href: "/settings", label: "Sozlamalar", icon: Settings },
];

const BOTTOM_NAV: NavEntry[] = [
  { href: "/", label: "Bugun", icon: Home },
  { href: "/calendar", label: "Kalendar", icon: CalendarDays },
  { href: "/reports", label: "Hisobotlar", icon: ChartColumn },
  { href: "/chats", label: "Chatlar", icon: MessageCircle },
  { href: "/settings", label: "Ko'proq", icon: MoreHorizontal },
];

const TELEGRAM_NAV: NavEntry[] = [
  { href: "/", label: "Bugun", icon: Home },
  { href: "/patients", label: "Bemorlar", icon: Users },
  { href: "/reports", label: "Hisobotlar", icon: ChartColumn },
  { href: "/chats", label: "Chatlar", icon: MessageCircle },
  { href: "/settings", label: "Sozlamalar", icon: Settings },
];

function featureAllows(href: string, features: Record<string, boolean>): boolean {
  if (href === "/reports") return features.reports !== false;
  if (href === "/recall") return features.recall !== false;
  return true;
}

function isActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function initialsOf(fullName: string): string {
  const parts = fullName
    .split(/\s+/)
    .filter(Boolean)
    .filter((part) => !/^dr\.?$/i.test(part));
  const letters = parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  return letters || "AK";
}

function LangSwitch() {
  const [lang, setLang] = useState<"uz" | "ru">("uz");
  return (
    <div className="shifo-lang" role="group" aria-label="Til">
      {(["uz", "ru"] as const).map((code) => (
        <button
          key={code}
          type="button"
          aria-pressed={lang === code}
          onClick={() => setLang(code)}
        >
          {code.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

export function AppShell({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, telegram, api } = useAuth();
  const [features, setFeatures] = useState<Record<string, boolean>>({});
  const nav = (telegram ? TELEGRAM_NAV : BOTTOM_NAV).filter((item) => featureAllows(item.href, features));

  useEffect(() => {
    if (!loading && !user && !telegram) {
      router.replace("/login");
    }
  }, [loading, user, router, telegram]);

  useEffect(() => {
    if (!user) return;
    void api.getClinicFeatures().then((result) => {
      const next: Record<string, boolean> = {};
      for (const feature of result.features) next[feature.key] = feature.enabled;
      setFeatures(next);
    }).catch(() => undefined);
  }, [api, user]);

  if (loading || !user) {
    if (telegram && !loading && !user) {
      return (
        <div className="shifo-login-page">
          <p>Telegram akkauntingiz ulanmagan. Avval veb-paneldan Shifokor botini ulang.</p>
        </div>
      );
    }
    return <PageLoader />;
  }

  return (
    <div className={telegram ? "shifo-app shifo-app-telegram" : "shifo-app"}>
      {telegram ? null : (
      <aside className="shifo-sidebar">
        <BrandLogo markSize={32} />
        <nav className="shifo-nav" aria-label="Asosiy menyu">
          {SIDEBAR_NAV.filter((item) => featureAllows(item.href, features)).map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="shifo-nav-item"
              aria-current={isActive(pathname, href) ? "page" : undefined}
            >
              <Icon size={24} strokeWidth={1.75} aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>
      </aside>
      )}
      <div className="shifo-main-column">
        <header className="shifo-topbar">
          <div className="shifo-topbar-title">
            <span className="shifo-topbar-mobile-logo">
              <BrandMark size={32} />
            </span>
            <h1>{title}</h1>
          </div>
          <div className="shifo-topbar-actions">
            <LangSwitch />
            <button type="button" className="shifo-icon-button" aria-label="Bildirishnomalar">
              <Bell size={24} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <span className="shifo-avatar" aria-label={user.fullName}>
              {initialsOf(user.fullName)}
            </span>
          </div>
        </header>
        <main id="content" className="shifo-content">
          {children}
        </main>
      </div>
      <nav className="shifo-bottom-nav" aria-label="Mobil menyu">
        {nav.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={isActive(pathname, href) ? "page" : undefined}
          >
            <Icon size={24} strokeWidth={1.75} aria-hidden="true" />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
