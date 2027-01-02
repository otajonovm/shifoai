import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminAuthProvider } from "../../lib/admin-auth";
import "./admin.css";

export const metadata: Metadata = {
  title: "ShifoAI Admin",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminAuthProvider>{children}</AdminAuthProvider>;
}
