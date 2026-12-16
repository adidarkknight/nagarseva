"use client";

import { create } from "zustand";

export type ThemeMode = "light" | "dark";

interface ShellState {
  theme: ThemeMode;
  isOffline: boolean;
  sosOpen: boolean;
  aiOpen: boolean;
  langStubOpen: boolean;
  showSkeletons: boolean;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setOffline: (offline: boolean) => void;
  setSosOpen: (open: boolean) => void;
  setAiOpen: (open: boolean) => void;
  setLangStubOpen: (open: boolean) => void;
  setShowSkeletons: (show: boolean) => void;
}

export const useShellStore = create<ShellState>((set) => ({
  theme: "light",
  isOffline: false,
  sosOpen: false,
  aiOpen: false,
  langStubOpen: false,
  showSkeletons: false,
  setTheme: (theme) => set({ theme }),
  toggleTheme: () =>
    set((state) => ({ theme: state.theme === "light" ? "dark" : "light" })),
  setOffline: (isOffline) => set({ isOffline }),
  setSosOpen: (sosOpen) => set({ sosOpen }),
  setAiOpen: (aiOpen) => set({ aiOpen }),
  setLangStubOpen: (langStubOpen) => set({ langStubOpen }),
  setShowSkeletons: (showSkeletons) => set({ showSkeletons }),
}));
