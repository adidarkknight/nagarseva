"use client";

import { create } from "zustand";

import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { type DemoCityCode, getInitialCityCode } from "@/lib/api";

export type ThemeMode = "light" | "dark";

interface ShellState {
  theme: ThemeMode;
  language: AppLocale;
  cityCode: DemoCityCode;
  cityDataQuality: string;
  isOffline: boolean;
  sosOpen: boolean;
  aiOpen: boolean;
  langModalOpen: boolean;
  cityModalOpen: boolean;
  showSkeletons: boolean;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setLanguage: (language: AppLocale) => void;
  setCityCode: (cityCode: DemoCityCode, dataQuality?: string) => void;
  setOffline: (offline: boolean) => void;
  setSosOpen: (open: boolean) => void;
  setAiOpen: (open: boolean) => void;
  setLangModalOpen: (open: boolean) => void;
  setCityModalOpen: (open: boolean) => void;
  setShowSkeletons: (show: boolean) => void;
}

export const useShellStore = create<ShellState>((set) => ({
  theme: "light",
  language: DEFAULT_LOCALE,
  cityCode: getInitialCityCode(),
  cityDataQuality: "synthetic",
  isOffline: false,
  sosOpen: false,
  aiOpen: false,
  langModalOpen: false,
  cityModalOpen: false,
  showSkeletons: false,
  setTheme: (theme) => set({ theme }),
  toggleTheme: () =>
    set((state) => ({ theme: state.theme === "light" ? "dark" : "light" })),
  setLanguage: (language) => set({ language }),
  setCityCode: (cityCode, cityDataQuality = "synthetic") =>
    set({ cityCode, cityDataQuality }),
  setOffline: (isOffline) => set({ isOffline }),
  setSosOpen: (sosOpen) => set({ sosOpen }),
  setAiOpen: (aiOpen) => set({ aiOpen }),
  setLangModalOpen: (langModalOpen) => set({ langModalOpen }),
  setCityModalOpen: (cityModalOpen) => set({ cityModalOpen }),
  setShowSkeletons: (showSkeletons) => set({ showSkeletons }),
}));
