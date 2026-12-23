"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function MiniAppEntryPage() {
  const router = useRouter();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get("tab");
    const id = params.get("id");
    if (tab === "chats") {
      router.replace(id ? `/chats?c=${encodeURIComponent(id)}` : "/chats");
      return;
    }
    if (tab === "patients") {
      router.replace(id ? `/patients/${encodeURIComponent(id)}` : "/patients");
      return;
    }
    if (tab === "settings") {
      router.replace("/settings");
      return;
    }
    router.replace(id ? `/?id=${encodeURIComponent(id)}` : "/");
  }, [router]);

  return (
    <div className="shifo-login-page">
      <p>Yuklanmoqda…</p>
    </div>
  );
}
