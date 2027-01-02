"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { AdminUser } from "@shifoai/schemas";
import { ApiError } from "@shifoai/api-client";
import { createWebApiClient } from "./api";

interface AdminAuthState {
  admin: AdminUser | null;
  accessToken: string | null;
  loading: boolean;
  setSession: (token: string, admin: AdminUser) => void;
  logout: () => Promise<void>;
  api: ReturnType<typeof createWebApiClient>;
}

const AdminAuthContext = createContext<AdminAuthState | null>(null);

let adminAccessTokenMemory: string | null = null;

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(adminAccessTokenMemory);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function boot(): Promise<void> {
      try {
        if (adminAccessTokenMemory) {
          const me = await createWebApiClient(adminAccessTokenMemory).adminMe();
          if (!cancelled) {
            setAdmin(me.admin);
            setAccessToken(adminAccessTokenMemory);
          }
          return;
        }
        const session = await createWebApiClient().adminRefresh();
        adminAccessTokenMemory = session.accessToken;
        if (!cancelled) {
          setAdmin(session.admin);
          setAccessToken(session.accessToken);
        }
      } catch (error) {
        if (!(error instanceof ApiError && (error.status === 401 || error.status === 403))) {
          // Stay signed out on refresh failure.
        }
        adminAccessTokenMemory = null;
        if (!cancelled) {
          setAdmin(null);
          setAccessToken(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  const setSession = useCallback((token: string, next: AdminUser) => {
    adminAccessTokenMemory = token;
    setAccessToken(token);
    setAdmin(next);
  }, []);

  const logout = useCallback(async () => {
    try {
      await createWebApiClient(adminAccessTokenMemory).adminLogout();
    } finally {
      adminAccessTokenMemory = null;
      setAccessToken(null);
      setAdmin(null);
    }
  }, []);

  const api = useMemo(() => createWebApiClient(accessToken), [accessToken]);

  const value = useMemo(
    () => ({ admin, accessToken, loading, setSession, logout, api }),
    [admin, accessToken, loading, setSession, logout, api],
  );

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}

export function useAdminAuth(): AdminAuthState {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error("AdminAuthProvider is missing");
  }
  return ctx;
}
