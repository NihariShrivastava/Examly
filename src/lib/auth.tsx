import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { UserSession } from '@shared/schemas.ts';
import { apiFetch, getAccessToken, setAccessToken } from './api.ts';

interface AuthContextValue {
  user: UserSession | null;
  profile: Record<string, unknown> | null;
  isLoading: boolean;
  login: (username: string, password: string) => Promise<UserSession>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<UserSession | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserSession | null>(null);
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshUser = useCallback(async (): Promise<UserSession | null> => {
    try {
      const data = await apiFetch<{ user: UserSession; profile: Record<string, unknown> | null }>(
        '/api/auth/me',
      );
      setUser(data.user);
      setProfile(data.profile);
      return data.user;
    } catch {
      setUser(null);
      setProfile(null);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (getAccessToken()) {
      refreshUser();
    } else {
      // Try refresh cookie silently on startup
      apiFetch<{ accessToken: string }>('/api/auth/refresh', {
        method: 'POST',
        skipAuthRefresh: true,
      })
        .then((res) => {
          if (res.accessToken) {
            setAccessToken(res.accessToken);
            return refreshUser();
          }
          setIsLoading(false);
          return null;
        })
        .catch(() => {
          setIsLoading(false);
        });
    }
  }, [refreshUser]);

  const login = async (username: string, password: string): Promise<UserSession> => {
    const res = await apiFetch<{ accessToken: string; user: UserSession }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
      skipAuthRefresh: true,
    });
    setAccessToken(res.accessToken);
    setUser(res.user);
    return res.user;
  };

  const logout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST', skipAuthRefresh: true }).catch(() => {});
    setAccessToken(null);
    setUser(null);
    setProfile(null);
  };

  return (
    <AuthContext.Provider value={{ user, profile, isLoading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
