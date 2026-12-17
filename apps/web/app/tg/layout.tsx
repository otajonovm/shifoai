import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Mini-ilova",
};

export default function MiniAppLayout({ children }: { children: ReactNode }) {
  return children;
}
