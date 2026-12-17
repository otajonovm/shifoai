"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Alert } from "@shifoai/ui";

type ToastTone = "success" | "danger" | "info";

export function useToast(): {
  show: (tone: ToastTone, text: string) => void;
  toast: ReactNode;
} {
  const [state, setState] = useState<{ tone: ToastTone; text: string } | null>(null);

  const show = useCallback((tone: ToastTone, text: string) => {
    setState({ tone, text });
  }, []);

  useEffect(() => {
    if (!state) {
      return;
    }
    const timer = window.setTimeout(() => setState(null), 3500);
    return () => window.clearTimeout(timer);
  }, [state]);

  const toast = state ? (
    <Alert tone={state.tone} onClose={() => setState(null)}>
      {state.text}
    </Alert>
  ) : null;

  return { show, toast };
}
