"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { AlertTriangle, Lock, Users } from "lucide-react";
import { BrandMark } from "./brand-logo";
import { useAdminAuth } from "../lib/admin-auth";

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { admin, loading, logout } = useAdminAuth();

  useEffect(() => {
    if (!loading && !admin) {
      router.replace("/admin/login");
    }
  }, [admin, loading, router]);

  if (loading || !admin) {
    return (
      <div className="admin-login">
        <p>Yuklanmoqda…</p>
      </div>
    );
  }

  const initial = admin.fullName.trim()[0]?.toUpperCase() ?? "A";

  return (
    <div className="admin-app">
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <BrandMark size={32} decorative />
          <span>ShifoAI Admin</span>
        </div>
        <Link
          href="/admin"
          className="admin-nav-item"
          aria-current={pathname === "/admin" || pathname.startsWith("/admin/clinics") ? "page" : undefined}
        >
          <Users size={20} />
          Kabinetlar
        </Link>
        <Link
          href="/admin/system"
          className="admin-nav-item"
          aria-current={pathname.startsWith("/admin/system") ? "page" : undefined}
        >
          <AlertTriangle size={20} />
          Tizim holati
        </Link>
        <div className="admin-sidebar-spacer" />
        <div className="admin-sidebar-footer">
          <div className="admin-user">
            <div className="admin-avatar">{initial}</div>
            <div>
              <strong>{admin.fullName}</strong>
              <span>Super Admin</span>
            </div>
          </div>
          <div className="admin-privacy">
            <Lock size={14} />
            O‘RQ-1125: bemor ma‘lumotlari yopiq
          </div>
          <button type="button" className="admin-filter" onClick={() => void logout().then(() => router.replace("/admin/login"))}>
            Chiqish
          </button>
        </div>
      </aside>
      <main className="admin-main" id="content">
        {children}
      </main>
    </div>
  );
}

export function AdminBadge({
  children,
  tone,
}: {
  children: ReactNode;
  tone: "success" | "warning" | "neutral" | "danger";
}) {
  return <span className={`admin-badge admin-badge-${tone}`}>{children}</span>;
}

export function statusTone(status: string): "success" | "warning" | "neutral" | "danger" {
  if (status === "active") return "success";
  if (status === "trial") return "warning";
  if (status === "suspended") return "neutral";
  return "neutral";
}

export function statusLabel(status: string): string {
  if (status === "active") return "Faol";
  if (status === "trial") return "Sinovda";
  if (status === "suspended") return "To‘xtatilgan";
  return status;
}

export function planLabel(plan: string, trialDaysLeft: number | null): string {
  if (plan === "trial") {
    return trialDaysLeft === null ? "Sinov" : `Sinov · ${trialDaysLeft} kun qoldi`;
  }
  if (plan === "start") return "Start";
  if (plan === "pro") return "Pro";
  return plan;
}

export function usd(value: number): string {
  return `$${value.toFixed(2)}`;
}
