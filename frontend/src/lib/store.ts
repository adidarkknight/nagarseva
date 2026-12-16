"use client";

import { create } from "zustand";

import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";

export type ThemeMode = "light" | "dark";

interface ShellState {
  theme: ThemeMode;
  language: AppLocale;
  isOffline: boolean;
  sosOpen: boolean;
  aiOpen: boolean;
  langModalOpen: boolean;
  showSkeletons: boolean;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setLanguage: (language: AppLocale) => void;
  setOffline: (offline: boolean) => void;
  setSosOpen: (open: boolean) => void;
  setAiOpen: (open: boolean) => void;
  setLangModalOpen: (open: boolean) => void;
  setShowSkeletons: (show: boolean) => void;
}

export const useShellStore = create<ShellState>((set) => ({
  theme: "light",
  language: DEFAULT_LOCALE,
  isOffline: false,
  sosOpen: false,
  aiOpen: false,
  langModalOpen: false,
  showSkeletons: false,
  setTheme: (theme) => set({ theme }),
  toggleTheme: () =>
    set((state) => ({ theme: state.theme === "light" ? "dark" : "light" })),
  setLanguage: (language) => set({ language }),
  setOffline: (isOffline) => set({ isOffline }),
  setSosOpen: (sosOpen) => set({ sosOpen }),
  setAiOpen: (aiOpen) => set({ aiOpen }),
  setLangModalOpen: (langModalOpen) => set({ langModalOpen }),
  setShowSkeletons: (showSkeletons) => set({ showSkeletons }),
}));
