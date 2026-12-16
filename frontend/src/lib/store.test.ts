import { describe, expect, it } from "vitest";

import { DEFAULT_LOCALE, isSupportedLocale, SUPPORTED_LOCALES } from "../i18n/config";
import { useAuthStore, type UserMe } from "./auth-store";
import { useShellStore } from "./store";

describe("shell store and i18n config", () => {
  it("toggles theme between light and dark", () => {
    useShellStore.setState({ theme: "light" });
    useShellStore.getState().toggleTheme();
    expect(useShellStore.getState().theme).toBe("dark");
    useShellStore.getState().toggleTheme();
    expect(useShellStore.getState().theme).toBe("light");
  });

  it("exposes all 8 supported Indian languages with IND default hi", () => {
    expect(SUPPORTED_LOCALES).toEqual(["en", "hi", "mr", "ta", "te", "bn", "gu", "pa"]);
    expect(DEFAULT_LOCALE).toBe("hi");
    expect(isSupportedLocale("ta")).toBe(true);
    expect(isSupportedLocale("xx")).toBe(false);
  });

  it("updates active cityCode in shell store", () => {
    useShellStore.getState().setCityCode("MUM", "synthetic");
    expect(useShellStore.getState().cityCode).toBe("MUM");
    expect(useShellStore.getState().cityDataQuality).toBe("synthetic");
  });

  it("manages auth tokens and user state cleanly", () => {
    const sampleUser: UserMe = {
      id: "u1",
      username: "ind_citizen_1",
      full_name: "Indore Citizen 1",
      phone_masked: "******0031",
      email: "ind_citizen_1@nagarseva.demo",
      role: "citizen",
      account_state: "approved",
      is_verified: true,
      preferred_language: "hi",
      city_id: "c1",
      city_code: "IND",
      ward_id: null,
      department_id: null,
      employee_id: null,
      bio: "",
      title_key: null,
      total_points: 0,
      current_streak: 0,
    };
    useAuthStore.getState().setAuth("acc-1", "ref-1", sampleUser);
    expect(useAuthStore.getState().accessToken).toBe("acc-1");
    expect(useAuthStore.getState().user?.username).toBe("ind_citizen_1");
    useAuthStore.getState().clearAuth();
    expect(useAuthStore.getState().accessToken).toBeNull();
    expect(useAuthStore.getState().user).toBeNull();
  });
});
