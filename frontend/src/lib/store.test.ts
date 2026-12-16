import { describe, expect, it } from "vitest";

import { getShellMessages } from "./shell-strings";
import { useShellStore } from "./store";

describe("shell store and messages", () => {
  it("toggles theme between light and dark", () => {
    useShellStore.setState({ theme: "light" });
    useShellStore.getState().toggleTheme();
    expect(useShellStore.getState().theme).toBe("dark");
    useShellStore.getState().toggleTheme();
    expect(useShellStore.getState().theme).toBe("light");
  });

  it("loads English shell messages without hard-coded blanks", () => {
    const t = getShellMessages();
    expect(t.app.name).toBe("NagarSeva");
    expect(t.nav.home).toBeTruthy();
    expect(t.nav.water).toBeTruthy();
    expect(t.actions.sos).toBe("SOS");
  });
});
