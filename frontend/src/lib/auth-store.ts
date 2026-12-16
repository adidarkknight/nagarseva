"use client";

import { create } from "zustand";

export interface UserMe {
  id: string;
  username: string;
  full_name: string;
  phone_masked: string | null;
  email: string | null;
  role: string;
  account_state: string;
  is_verified: boolean;
  preferred_language: string;
  city_id: string | null;
  city_code: string | null;
  ward_id: string | null;
  department_id: string | null;
  employee_id: string | null;
  avatar_url?: string | null;
  bio: string;
  title_key: string | null;
  total_points: number;
  current_streak: number;
}

interface PersistedAuth {
  accessToken: string;
  refreshToken: string;
  user: UserMe;
}

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: UserMe | null;
  hydrated: boolean;
  hydrate: () => void;
  setAuth: (accessToken: string, refreshToken: string, user: UserMe) => void;
  setUser: (user: UserMe) => void;
  clearAuth: () => void;
}

const STORAGE_KEY = "nagarseva-auth";

export const useAuthStore = create<AuthState>((set, get) => ({
  accessToken: null,
  refreshToken: null,
  user: null,
  hydrated: false,

  hydrate: () => {
    if (get().hydrated || typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedAuth>;
        if (parsed.accessToken && parsed.refreshToken && parsed.user) {
          set({
            accessToken: parsed.accessToken,
            refreshToken: parsed.refreshToken,
            user: parsed.user,
            hydrated: true,
          });
          return;
        }
      }
    } catch {
      window.localStorage.removeItem(STORAGE_KEY);
    }
    set({ hydrated: true });
  },

  setAuth: (accessToken, refreshToken, user) => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ accessToken, refreshToken, user })
      );
    }
    set({ accessToken, refreshToken, user, hydrated: true });
  },

  setUser: (user) => {
    const { accessToken, refreshToken } = get();
    if (typeof window !== "undefined" && accessToken && refreshToken) {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ accessToken, refreshToken, user })
      );
    }
    set({ user });
  },

  clearAuth: () => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(STORAGE_KEY);
    }
    set({ accessToken: null, refreshToken: null, user: null, hydrated: true });
  },
}));
