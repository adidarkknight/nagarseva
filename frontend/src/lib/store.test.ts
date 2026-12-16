import { describe, expect, it } from "vitest";

import { DEFAULT_LOCALE, isSupportedLocale, SUPPORTED_LOCALES } from "../i18n/config";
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
});
