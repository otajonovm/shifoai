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
import type { AuthSession, AuthUser } from "@shifoai/schemas";
import { ApiError } from "@shifoai/api-client";
import { createWebApiClient } from "./api";
import { readAccessToken, writeAccessToken } from "./auth-storage";
import { loadTelegramWebApp } from "./telegram-webapp";

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  loading: boolean;
  telegram: boolean;
  login: (identifier: string, password: string, clinicSlug?: string) => Promise<void>;
  applySession: (session: AuthSession) => void;
  logout: () => Promise<void>;
  api: ReturnType<typeof createWebApiClient>;
}

const AuthContext = createContext<AuthState | null>(null);

type BootstrapResult =
  | { kind: "session"; session: AuthSession; telegram: boolean }
  | { kind: "anonymous"; telegram: boolean };

let bootstrapPromise: Promise<BootstrapResult> | null = null;

async function bootstrapSession(): Promise<BootstrapResult> {
  const webApp = await loadTelegramWebApp();
  const initData = webApp?.initData?.trim() ?? "";
  if (initData) {
    const session = await createWebApiClient(null, { credentials: "omit" }).telegramWebApp({
      initData,
    });
    return { kind: "session", session, telegram: true };
  }

  const existing = readAccessToken();
  if (existing) {
    try {
      const me = await createWebApiClient(existing).me();
      return {
        kind: "session",
        session: { accessToken: existing, expiresIn: 0, user: me.user },
        telegram: false,
      };
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        throw error;
      }
    }
  }

  try {
    const refreshed = await createWebApiClient().refresh();
    return { kind: "session", session: refreshed, telegram: false };
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      return { kind: "anonymous", telegram: false };
    }
    throw error;
  }
}

function getBootstrapPromise(): Promise<BootstrapResult> {
  if (!bootstrapPromise) {
    bootstrapPromise = bootstrapSession().catch((error: unknown) => {
      bootstrapPromise = null;
      throw error;
    });
  }
  return bootstrapPromise;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [telegram, setTelegram] = useState(false);

  const applySession = useCallback((token: string, nextUser: AuthUser) => {
    writeAccessToken(token);
    setAccessToken(token);
    setUser(nextUser);
  }, []);

  const clearSession = useCallback(() => {
    writeAccessToken(null);
    setAccessToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function bootstrap(): Promise<void> {
      try {
        const result = await getBootstrapPromise();
        if (cancelled) return;
        setTelegram(result.telegram);
        if (result.kind === "session") {
          applySession(result.session.accessToken, result.session.user);
        } else {
          clearSession();
        }
      } catch {
        if (!cancelled) {
          clearSession();
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [applySession, clearSession]);

  const login = useCallback(
    async (identifier: string, password: string, clinicSlug?: string) => {
      const session = await createWebApiClient().login({
        identifier,
        password,
        ...(clinicSlug ? { clinicSlug } : {}),
      });
      bootstrapPromise = null;
      applySession(session.accessToken, session.user);
    },
    [applySession],
  );

  const applyExternalSession = useCallback(
    (session: AuthSession) => {
      bootstrapPromise = null;
      applySession(session.accessToken, session.user);
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    try {
      if (!telegram) {
        await createWebApiClient(accessToken).logout();
      }
    } finally {
      bootstrapPromise = null;
      clearSession();
    }
  }, [accessToken, clearSession, telegram]);

  const value = useMemo<AuthState>(
    () => ({
      user,
      accessToken,
      loading,
      telegram,
      login,
      applySession: applyExternalSession,
      logout,
      api: createWebApiClient(accessToken, telegram ? { credentials: "omit" } : undefined),
    }),
    [user, accessToken, loading, telegram, login, applyExternalSession, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return value;
}
