"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { FeatureKey } from "@shifoai/schemas";
import { PageLoader } from "@shifoai/ui";
import { useAuth } from "../lib/auth-context";

export function FeatureGate({
  feature,
  children,
}: {
  feature: FeatureKey;
  children: ReactNode;
}) {
  const { api, user } = useAuth();
  const [enabled, setEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    if (!user) return;
    void api
      .getClinicFeatures()
      .then((result) => {
        setEnabled(result.features.find((row) => row.key === feature)?.enabled ?? true);
      })
      .catch(() => setEnabled(true));
  }, [api, feature, user]);

  if (enabled === null) {
    return <PageLoader compact label="Yuklanmoqda…" />;
  }
  if (enabled === false) {
    return <p>Bu funksiya ushbu kabinet uchun o‘chirilgan.</p>;
  }
  return children;
}
