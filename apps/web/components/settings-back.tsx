import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export function SettingsBack() {
  return (
    <Link href="/settings" className="shifo-back">
      <ArrowLeft size={24} strokeWidth={1.75} aria-hidden="true" />
      Sozlamalar
    </Link>
  );
}
