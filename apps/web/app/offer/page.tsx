"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Button, Card } from "@shifoai/ui";

function tokenFromHash(): string {
  if (typeof window === "undefined") return "";
  const raw = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : window.location.hash;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function SlotOfferPageInner() {
  const search = useSearchParams();
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState("");

  useEffect(() => {
    setToken(tokenFromHash());
  }, []);

  async function respond(action: "accept" | "decline"): Promise<void> {
    const clinicId = search.get("clinic");
    if (!clinicId || token.length < 32) {
      setResult("Taklif havolasi noto'g'ri.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/public/smart-calendar/offers/${action}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ clinicId, token }),
      });
      if (!response.ok) {
        setResult(response.status === 409
          ? "Taklif muddatidan o'tgan yoki allaqachon ishlatilgan."
          : "Javobni qabul qilib bo'lmadi.");
        return;
      }
      setResult(action === "accept"
        ? "Qabul tasdiqlandi."
        : "Rad etishingiz qayd etildi.");
    } catch {
      setResult("Internet bilan bog'lanib bo'lmadi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 16 }}>
      <Card>
        <div className="shifo-stack" style={{ maxWidth: 420 }}>
          <h1>Qabul taklifi</h1>
          {result ? (
            <p>{result}</p>
          ) : (
            <>
              <p>Taklifni tasdiqlash yoki rad etish mumkin.</p>
              <div className="shifo-row">
                <Button type="button" disabled={busy} onClick={() => void respond("accept")}>
                  Ha, band qilaman
                </Button>
                <Button type="button" disabled={busy} onClick={() => void respond("decline")}>
                  Rad etaman
                </Button>
              </div>
            </>
          )}
        </div>
      </Card>
    </main>
  );
}

export default function SlotOfferPage() {
  return (
    <Suspense fallback={<main style={{ minHeight: "100vh", display: "grid", placeItems: "center" }}>Yuklanmoqda…</main>}>
      <SlotOfferPageInner />
    </Suspense>
  );
}
