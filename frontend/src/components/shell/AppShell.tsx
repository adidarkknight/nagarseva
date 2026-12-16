"use client";

import * as React from "react";
import {
  ClipboardCheck,
  Droplets,
  FileText,
  Home,
  Moon,
  Plus,
  Shield,
  ShieldAlert,
  Sparkles,
  Sun,
  User,
  WifiOff,
  Wrench,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { CitySelector } from "@/components/shell/CitySelector";
import { LanguageSwitcher } from "@/components/shell/LanguageSwitcher";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Sheet } from "@/components/ui/sheet";
import { Link, usePathname } from "@/i18n/routing";
import { getFallbackCity } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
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
  const tApp = useTranslations("app");
  const tNav = useTranslations("nav");
  const tActions = useTranslations("actions");
  const tShell = useTranslations("shell");
  const tAuth = useTranslations("auth");
  const tAdmin = useTranslations("admin");
  const authUser = useAuthStore((s) => s.user);

  const {
    theme,
    toggleTheme,
    cityCode,
    isOffline,
    sosOpen,
    setSosOpen,
    aiOpen,
    setAiOpen,
  } = useShellStore();

  const activeCity = getFallbackCity(cityCode);
  const activeCityLabel = `${activeCity.name} (${activeCity.code})`;

  const navItems: NavItem[] = [
    { href: "/", label: tNav("home"), icon: Home },
    { href: "/complaints", label: tNav("complaints"), icon: FileText },
    { href: "/file", label: tNav("file"), icon: Plus, isPrimaryAction: true },
    { href: "/water", label: tNav("water"), icon: Droplets },
    { href: "/profile", label: tNav("profile"), icon: User },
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
            <p className="truncate text-sm font-bold tracking-tight">{tApp("name")}</p>
            <p className="truncate text-[11px] text-muted-foreground">{activeCityLabel}</p>
          </div>
        </div>

        <nav aria-label={tNav("primaryAria")} className="flex-1 space-y-1.5 p-3">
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
          {(authUser?.role === "dept_officer" ||
            authUser?.role === "admin" ||
            authUser?.role === "super_admin") && (
            <Link
              href="/operations"
              data-testid="sidebar-operations-link"
              className={cn(
                "flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors",
                isActive("/operations")
                  ? "bg-accent text-accent-foreground font-semibold"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Wrench className="h-4 w-4 shrink-0" />
              <span className="truncate">{tNav("operations")}</span>
            </Link>
          )}
          {(authUser?.role === "worker" ||
            authUser?.role === "admin" ||
            authUser?.role === "super_admin") && (
            <Link
              href="/worker"
              data-testid="sidebar-worker-link"
              className={cn(
                "flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors",
                isActive("/worker")
                  ? "bg-accent text-accent-foreground font-semibold"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <ClipboardCheck className="h-4 w-4 shrink-0" />
              <span className="truncate">{tNav("worker")}</span>
            </Link>
          )}
          {(authUser?.role === "admin" || authUser?.role === "super_admin") && (
            <Link
              href="/admin"
              data-testid="sidebar-admin-link"
              className={cn(
                "flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors",
                isActive("/admin")
                  ? "bg-accent text-accent-foreground font-semibold"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Shield className="h-4 w-4 shrink-0" />
              <span className="truncate">{tAdmin("navLabel")}</span>
            </Link>
          )}
        </nav>

        <div className="space-y-2 border-t border-border p-3">
          {authUser ? (
            <Link
              href="/profile"
              className="block truncate rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              @{authUser.username} · {authUser.role}
            </Link>
          ) : (
            <Link href="/auth" className="block">
              <Button variant="outline" size="sm" className="w-full">
                {tAuth("signInCta")}
              </Button>
            </Link>
          )}
          <div className="flex items-center justify-between gap-2 rounded-xl bg-muted/60 px-3 py-2">
            <Badge variant="secondary">{tApp("demoBadge")}</Badge>
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              aria-label={theme === "light" ? tActions("themeDark") : tActions("themeLight")}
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
            <CitySelector />
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <LanguageSwitcher />
            <Button
              variant="outline"
              size="icon"
              onClick={toggleTheme}
              aria-label={theme === "light" ? tActions("themeDark") : tActions("themeLight")}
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
            className="flex shrink-0 items-center gap-2 border-b border-amber-500/30 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-900 dark:text-amber-200"
          >
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{tApp("offlineBanner")}</span>
          </div>
        )}

        {/* Fixed Content Viewport + Floating SOS / AI Controls */}
        <main className="relative flex-1 min-h-0 overflow-hidden p-3 pb-16 sm:p-5 sm:pb-20">
          <div className="h-full w-full overflow-hidden">{children}</div>

          {/* Floating SOS Button */}
          <Button
            variant="destructive"
            onClick={() => setSosOpen(true)}
            aria-label={tActions("sosLabel")}
            className="absolute bottom-3 left-3 z-30 h-11 rounded-full px-4 shadow-lg sm:bottom-5 sm:left-5"
          >
            <ShieldAlert className="h-4 w-4" />
            <span className="font-semibold">{tActions("sos")}</span>
          </Button>

          {/* Global AI Assistant Button */}
          <Button
            variant="secondary"
            onClick={() => setAiOpen(true)}
            aria-label={tActions("aiLabel")}
            className="absolute bottom-3 right-3 z-30 h-11 rounded-full px-4 shadow-lg sm:bottom-5 sm:right-5"
          >
            <Sparkles className="h-4 w-4" />
            <span className="font-semibold">{tActions("ai")}</span>
          </Button>
        </main>

        {/* Mobile Bottom Tab Bar */}
        <nav
          aria-label={tNav("mobileAria")}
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
                  className="flex flex-col items-center justify-center gap-0.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="truncate max-w-full px-0.5 text-[10px] font-semibold leading-tight text-primary">
                    {item.label}
                  </span>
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
                  active ? "font-semibold text-primary" : "text-muted-foreground"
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
      <aside className="hidden overflow-hidden xl:flex xl:w-80 xl:shrink-0 xl:flex-col xl:gap-3 xl:border-l xl:border-border xl:bg-card/60 xl:p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">{tShell("rightPanelTitle")}</h2>
          <Badge variant="default">{activeCityLabel}</Badge>
        </div>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">{tShell("rightPanelWater")}</CardTitle>
            <CardDescription>{tShell("rightPanelWaterDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            <Badge variant="secondary">{tShell("rightPanelWaterBadge1")}</Badge>
            <Badge variant="resolved">{tShell("rightPanelWaterBadge2")}</Badge>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">{tShell("rightPanelCivic")}</CardTitle>
            <CardDescription>{tShell("rightPanelCivicDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            <Badge variant="pending">{tShell("rightPanelCivicBadge1")}</Badge>
            <Badge variant="resolved">{tShell("rightPanelCivicBadge2")}</Badge>
          </CardContent>
        </Card>
      </aside>

      {/* SOS Sheet */}
      <Sheet open={sosOpen} onClose={() => setSosOpen(false)} title={tShell("sosTitle")} closeLabel={tActions("close")}>
        <p className="mb-3 text-sm text-muted-foreground">{tShell("sosSubtitle")}</p>
        <div className="mb-3 grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3">
            <p className="text-xs text-muted-foreground">{tShell("sosEmergencyLabel")}</p>
            <p className="text-lg font-bold text-civic-danger">112</p>
          </div>
          <div className="rounded-xl border border-border bg-muted/50 p-3">
            <p className="text-xs text-muted-foreground">{tShell("sosFireAmbulanceLabel")}</p>
            <p className="text-lg font-bold">101 / 108</p>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{tShell("sosNote")}</p>
      </Sheet>

      {/* AI Assistant Sheet */}
      <Sheet open={aiOpen} onClose={() => setAiOpen(false)} title={tShell("aiTitle")} closeLabel={tActions("close")}>
        <p className="mb-3 text-sm text-muted-foreground">{tShell("aiSubtitle")}</p>
        <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
          {tShell("aiNote")}
        </div>
      </Sheet>
    </div>
  );
}
