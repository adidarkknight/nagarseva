"use client";

import * as React from "react";
import { Check, Globe } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { type AppLocale, LOCALE_METADATA, SUPPORTED_LOCALES } from "@/i18n/config";
import { usePathname, useRouter } from "@/i18n/routing";
import { updateUserLanguage } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { useShellStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export function LanguageSwitcher() {
  const activeLocale = useLocale() as AppLocale;
  const router = useRouter();
  const pathname = usePathname();
  const tActions = useTranslations("actions");
  const tShell = useTranslations("shell");

  const langModalOpen = useShellStore((s) => s.langModalOpen);
  const setLangModalOpen = useShellStore((s) => s.setLangModalOpen);
  const setLanguage = useShellStore((s) => s.setLanguage);

  React.useEffect(() => {
    setLanguage(activeLocale);
    window.localStorage.setItem("nagarseva-lang", activeLocale);
    document.cookie = `NEXT_LOCALE=${activeLocale}; path=/; max-age=31536000; SameSite=Lax`;
  }, [activeLocale, setLanguage]);

  const handleSelectLocale = async (nextLocale: AppLocale) => {
    setLanguage(nextLocale);
    window.localStorage.setItem("nagarseva-lang", nextLocale);
    document.cookie = `NEXT_LOCALE=${nextLocale}; path=/; max-age=31536000; SameSite=Lax`;
    if (useAuthStore.getState().accessToken) {
      updateUserLanguage(nextLocale).catch(() => {});
    }
    setLangModalOpen(false);
    router.replace(pathname || "/", { locale: nextLocale });
  };

  const currentMeta = LOCALE_METADATA[activeLocale] ?? LOCALE_METADATA.hi;

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setLangModalOpen(true)}
        aria-label={tActions("languageLabel")}
        title={tActions("languageLabel")}
        data-testid="language-switcher-trigger"
        className="min-h-[44px] gap-1.5 px-2.5"
      >
        <Globe className="h-4 w-4 shrink-0" />
        <span className="text-xs font-semibold uppercase">{currentMeta.code}</span>
      </Button>

      <Sheet
        open={langModalOpen}
        onClose={() => setLangModalOpen(false)}
        title={tShell("languageTitle")}
        closeLabel={tActions("close")}
      >
        <p className="mb-3 text-xs text-muted-foreground">{tShell("languageSubtitle")}</p>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={tActions("languageLabel")}>
          {SUPPORTED_LOCALES.map((code) => {
            const meta = LOCALE_METADATA[code];
            const selected = code === activeLocale;
            return (
              <button
                key={code}
                type="button"
                role="radio"
                aria-checked={selected}
                data-testid={`lang-option-${code}`}
                onClick={() => handleSelectLocale(code)}
                className={cn(
                  "flex min-h-[52px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selected
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-card text-foreground hover:bg-muted"
                )}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{meta.nativeName}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{meta.englishName}</p>
                </div>
                {selected && <Check className="h-4 w-4 shrink-0 text-primary" />}
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-[11px] text-muted-foreground">{tShell("languageSavedNote")}</p>
      </Sheet>
    </>
  );
}
