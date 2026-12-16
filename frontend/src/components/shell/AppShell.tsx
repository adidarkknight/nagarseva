"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Droplets,
  FileText,
  Globe,
  Home,
  Moon,
  Plus,
  ShieldAlert,
  Sparkles,
  Sun,
  User,
  WifiOff,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Sheet } from "@/components/ui/sheet";
import { getShellMessages } from "@/lib/shell-strings";
import { useShellStore } from "@/lib/store";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  isPrimaryAction?: boolean;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const t = getShellMessages();

  const {
    theme,
    toggleTheme,
    isOffline,
    sosOpen,
    setSosOpen,
    aiOpen,
    setAiOpen,
    langStubOpen,
    setLangStubOpen,
  } = useShellStore();

  const navItems: NavItem[] = [
    { href: "/", label: t.nav.home, icon: Home },
    { href: "/complaints", label: t.nav.complaints, icon: FileText },
    { href: "/file", label: t.nav.file, icon: Plus, isPrimaryAction: true },
    { href: "/water", label: t.nav.water, icon: Droplets },
    { href: "/profile", label: t.nav.profile, icon: User },
  ];

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <div className="flex h-[100dvh] w-full max-w-full overflow-hidden bg-background text-foreground">
      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex md:w-64 md:shrink-0 md:flex-col md:border-r md:border-border md:bg-card">
        <div className="flex h-14 items-center gap-2.5 border-b border-border px-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Droplets className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-tight">{t.app.name}</p>
            <p className="truncate text-[11px] text-muted-foreground">{t.shell.cityLabel}</p>
          </div>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 space-y-1.5 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  item.isPrimaryAction
                    ? "bg-primary text-primary-foreground hover:opacity-95 shadow-sm"
                    : active
                    ? "bg-accent text-accent-foreground font-semibold"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-3">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-muted/60 px-3 py-2">
            <Badge variant="secondary">{t.app.demoBadge}</Badge>
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              aria-label={theme === "light" ? t.actions.themeDark : t.actions.themeLight}
            >
              {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </Button>
          </div>
        </div>
      </aside>

      {/* Center Column (Top Bar + Viewport + Mobile Bottom Tabs) */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border bg-card/95 px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground md:hidden">
              <Droplets className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <span className="block truncate text-sm font-bold md:hidden">{t.app.name}</span>
              <Badge variant="outline" className="text-[11px]">
                {t.shell.cityLabel}
              </Badge>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              variant="outline"
              size="icon"
              onClick={() => setLangStubOpen(true)}
              aria-label={t.actions.languageLabel}
              title={t.actions.languageLabel}
            >
              <Globe className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={toggleTheme}
              aria-label={theme === "light" ? t.actions.themeDark : t.actions.themeLight}
              className="md:hidden"
            >
              {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </Button>
          </div>
        </header>

        {/* Offline Banner */}
        {isOffline && (
          <div
            role="status"
            className="flex shrink-0 items-center gap-2 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-900 dark:text-amber-200 border-b border-amber-500/30"
          >
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t.app.offlineBanner}</span>
          </div>
        )}

        {/* Fixed Content Viewport + Floating SOS / AI Controls */}
        <main className="relative flex-1 min-h-0 overflow-hidden p-3 pb-16 sm:p-5 sm:pb-20">
          <div className="h-full w-full overflow-hidden">{children}</div>

          {/* Floating SOS Button (visible on every screen) */}
          <Button
            variant="destructive"
            onClick={() => setSosOpen(true)}
            aria-label={t.actions.sosLabel}
            className="absolute bottom-3 left-3 z-30 h-11 rounded-full px-4 shadow-lg sm:bottom-5 sm:left-5"
          >
            <ShieldAlert className="h-4 w-4" />
            <span className="font-semibold">{t.actions.sos}</span>
          </Button>

          {/* Global AI Assistant Button (visible on every screen) */}
          <Button
            variant="secondary"
            onClick={() => setAiOpen(true)}
            aria-label={t.actions.aiLabel}
            className="absolute bottom-3 right-3 z-30 h-11 rounded-full px-4 shadow-lg sm:bottom-5 sm:right-5"
          >
            <Sparkles className="h-4 w-4" />
            <span className="font-semibold">{t.actions.ai}</span>
          </Button>
        </main>

        {/* Mobile Bottom Tab Bar */}
        <nav
          aria-label="Mobile navigation"
          className="grid h-16 shrink-0 grid-cols-5 items-center border-t border-border bg-card px-1 md:hidden"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            if (item.isPrimaryAction) {
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex flex-col items-center justify-center gap-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="text-[10px] font-semibold text-primary">{item.label}</span>
                </Link>
              );
            }
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active ? "text-primary font-semibold" : "text-muted-foreground"
                )}
              >
                <Icon className="h-4 w-4" />
                <span className="truncate text-[10px]">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Desktop Optional Right Panel */}
      <aside className="hidden xl:flex xl:w-80 xl:shrink-0 xl:flex-col xl:gap-3 xl:border-l xl:border-border xl:bg-card/60 xl:p-4 overflow-hidden">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">{t.shell.rightPanelTitle}</h2>
          <Badge variant="default">{t.shell.cityLabel}</Badge>
        </div>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">{t.shell.rightPanelWater}</CardTitle>
            <CardDescription>{t.shell.rightPanelWaterDesc}</CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            <Badge variant="secondary">1000–10000 L</Badge>
            <Badge variant="resolved">Smart Batch</Badge>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">{t.shell.rightPanelCivic}</CardTitle>
            <CardDescription>{t.shell.rightPanelCivicDesc}</CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            <Badge variant="pending">SLA Tracked</Badge>
            <Badge variant="resolved">Proof Required</Badge>
          </CardContent>
        </Card>
      </aside>

      {/* SOS Sheet Stub */}
      <Sheet open={sosOpen} onClose={() => setSosOpen(false)} title={t.shell.sosTitle} closeLabel={t.actions.close}>
        <p className="text-sm text-muted-foreground mb-3">{t.shell.sosSubtitle}</p>
        <div className="grid grid-cols-2 gap-2 mb-3">
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3">
            <p className="text-xs text-muted-foreground">Emergency</p>
            <p className="text-lg font-bold text-civic-danger">112</p>
          </div>
          <div className="rounded-xl border border-border bg-muted/50 p-3">
            <p className="text-xs text-muted-foreground">Fire / Ambulance</p>
            <p className="text-lg font-bold">101 / 108</p>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{t.shell.sosNote}</p>
      </Sheet>

      {/* AI Assistant Sheet Stub */}
      <Sheet open={aiOpen} onClose={() => setAiOpen(false)} title={t.shell.aiTitle} closeLabel={t.actions.close}>
        <p className="text-sm text-muted-foreground mb-3">{t.shell.aiSubtitle}</p>
        <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
          {t.shell.aiNote}
        </div>
      </Sheet>

      {/* Language Switcher Sheet Stub */}
      <Sheet
        open={langStubOpen}
        onClose={() => setLangStubOpen(false)}
        title={t.shell.languageStubTitle}
        closeLabel={t.actions.close}
      >
        <p className="text-sm text-muted-foreground">{t.shell.languageStubBody}</p>
      </Sheet>
    </div>
  );
}
