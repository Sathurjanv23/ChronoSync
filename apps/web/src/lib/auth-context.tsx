'use client';

import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { apiClient, ApiError, setUnauthorizedHandler } from './api-client';
import type { AuthUser } from '@/types/api';

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  sessionExpiredMessage: string | null;
  clearSessionExpiredMessage: () => void;
  login: (email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<AuthUser | null>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [sessionExpiredMessage, setSessionExpiredMessage] = React.useState<string | null>(null);

  const clearSessionState = React.useCallback(
    (expiredMessage?: string) => {
      setUser(null);
      void queryClient.cancelQueries().then(() => queryClient.clear());
      queryClient.clear();
      if (expiredMessage) {
        setSessionExpiredMessage(expiredMessage);
      }
    },
    [queryClient],
  );

  React.useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSessionState('Your session expired. Please sign in again.');
      router.replace('/login');
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSessionState, router]);

  const refreshUser = React.useCallback(async (): Promise<AuthUser | null> => {
    try {
      const data = await apiClient.auth.me();
      setUser(data.user);
      return data.user;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
        return null;
      }
      setUser(null);
      return null;
    }
  }, []);

  React.useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await apiClient.auth.me();
        if (active) {
          setUser(data.user);
        }
      } catch {
        if (active) {
          setUser(null);
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const login = React.useCallback(
    async (email: string, password: string): Promise<AuthUser> => {
      await queryClient.cancelQueries();
      queryClient.clear();
      setSessionExpiredMessage(null);
      const data = await apiClient.auth.login(email, password);
      setUser(data.user);
      return data.user;
    },
    [queryClient],
  );

  const logout = React.useCallback(async (): Promise<void> => {
    try {
      await apiClient.auth.logout();
    } finally {
      clearSessionState();
      router.replace('/login');
    }
  }, [clearSessionState, router]);

  const clearSessionExpiredMessage = React.useCallback(() => {
    setSessionExpiredMessage(null);
  }, []);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      sessionExpiredMessage,
      clearSessionExpiredMessage,
      login,
      logout,
      refreshUser,
    }),
    [
      user,
      isLoading,
      sessionExpiredMessage,
      clearSessionExpiredMessage,
      login,
      logout,
      refreshUser,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
