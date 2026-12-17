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
import type { AuthUser } from "@shifoai/schemas";
import { ApiError } from "@shifoai/api-client";
import { createWebApiClient } from "./api";
import { readAccessToken, writeAccessToken } from "./auth-storage";

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  api: ReturnType<typeof createWebApiClient>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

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
      const existing = readAccessToken();
      try {
        if (existing) {
          try {
            const me = await createWebApiClient(existing).me();
            if (!cancelled) {
              applySession(existing, me.user);
            }
            return;
          } catch (error) {
            if (!(error instanceof ApiError && error.status === 401)) {
              throw error;
            }
            const refreshed = await createWebApiClient().refresh();
            if (!cancelled) {
              applySession(refreshed.accessToken, refreshed.user);
            }
            return;
          }
        }
        const refreshed = await createWebApiClient().refresh();
        if (!cancelled) {
          applySession(refreshed.accessToken, refreshed.user);
        }
      } catch (error) {
        if (!cancelled) {
          clearSession();
          if (!(error instanceof ApiError && (error.status === 401 || error.status === 403))) {
            // Ignore bootstrap failures; login page will handle them.
          }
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
    async (identifier: string, password: string) => {
      const session = await createWebApiClient().login({ identifier, password });
      applySession(session.accessToken, session.user);
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    try {
      await createWebApiClient(accessToken).logout();
    } finally {
      clearSession();
    }
  }, [accessToken, clearSession]);

  const value = useMemo<AuthState>(
    () => ({
      user,
      accessToken,
      loading,
      login,
      logout,
      api: createWebApiClient(accessToken),
    }),
    [user, accessToken, loading, login, logout],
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
