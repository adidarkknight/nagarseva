"use client";

import * as React from "react";
import { CheckCircle2, Clock, Droplets, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/routing";
import { getFallbackCity } from "@/lib/api";
import { useShellStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type HomeTab = "overview" | "metrics" | "updates";

export default function HomePage() {
  const locale = useLocale();
  const tHome = useTranslations("home");
  const tActions = useTranslations("actions");
  const tCity = useTranslations("city");

  const [activeTab, setActiveTab] = React.useState<HomeTab>("overview");
  const cityCode = useShellStore((s) => s.cityCode);
  const cityDataQuality = useShellStore((s) => s.cityDataQuality);
  const showSkeletons = useShellStore((s) => s.showSkeletons);
  const setShowSkeletons = useShellStore((s) => s.setShowSkeletons);

  const activeCity = getFallbackCity(cityCode);
  const fmt = React.useMemo(() => new Intl.NumberFormat(locale), [locale]);

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden">
      {/* Compact Tab Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label={tHome("tabsAria")}
          className="inline-flex rounded-xl border border-border bg-muted/60 p-1"
        >
          {(
            [
              ["overview", tHome("tabOverview")],
              ["metrics", tHome("tabMetrics")],
              ["updates", tHome("tabUpdates")],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activeTab === key}
              onClick={() => setActiveTab(key)}
              className={cn(
                "min-h-[36px] rounded-lg px-2.5 text-xs font-medium transition-colors sm:px-3",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                activeTab === key
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowSkeletons(!showSkeletons)}
          aria-pressed={showSkeletons}
        >
          {tActions("toggleSkeleton")}
        </Button>
      </div>

      {/* Tabbed Content (zero page-level scroll) */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {showSkeletons ? (
          <div className="grid h-full grid-cols-1 gap-3 sm:grid-cols-2">
            <Skeleton className="h-36 w-full" />
            <Skeleton className="h-36 w-full" />
            <Skeleton className="hidden h-36 w-full sm:block" />
            <Skeleton className="hidden h-36 w-full sm:block" />
          </div>
        ) : activeTab === "overview" ? (
          <div className="flex h-full flex-col gap-3 overflow-hidden">
            <Card className="shrink-0 bg-gradient-to-br from-primary/10 via-card to-secondary/10">
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base sm:text-lg">{tHome("heroTitle")}</CardTitle>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="secondary">
                      {activeCity.name} ({activeCity.code})
                    </Badge>
                    {cityDataQuality === "synthetic" && (
                      <Badge
                        variant="pending"
                        data-testid="mobile-demo-data-badge"
                        className="sm:hidden"
                      >
                        {tCity("demoDataBadge")}
                      </Badge>
                    )}
                  </div>
                </div>
                <CardDescription className="text-xs sm:text-sm">{tHome("heroDesc")}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Link href="/file">
                  <Button size="sm">
                    <Plus className="h-4 w-4" />
                    {tHome("quickFile")}
                  </Button>
                </Link>
                <Link href="/water">
                  <Button variant="secondary" size="sm">
                    <Droplets className="h-4 w-4" />
                    {tHome("quickWater")}
                  </Button>
                </Link>
              </CardContent>
            </Card>

            <div className="grid shrink-0 grid-cols-3 gap-2 sm:gap-3">
              <Card className="p-3">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-civic-resolved" />
                  <span className="truncate">{tHome("statResolved")}</span>
                </div>
                <p className="mt-1 text-lg font-bold sm:text-2xl">{fmt.format(1284)}</p>
              </Card>
              <Card className="p-3">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-civic-pending" />
                  <span className="truncate">{tHome("statPending")}</span>
                </div>
                <p className="mt-1 text-lg font-bold sm:text-2xl">{fmt.format(142)}</p>
              </Card>
              <Card className="p-3">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Droplets className="h-3.5 w-3.5 shrink-0 text-civic-teal" />
                  <span className="truncate">{tHome("statTankers")}</span>
                </div>
                <p className="mt-1 text-lg font-bold sm:text-2xl">{fmt.format(48000)}</p>
              </Card>
            </div>
          </div>
        ) : activeTab === "metrics" ? (
          <Card className="h-full overflow-hidden">
            <CardHeader>
              <CardTitle>{tHome("tabMetrics")}</CardTitle>
              <CardDescription>{tHome("metricsDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Badge variant="resolved">{tHome("metricsSlaBadge")}</Badge>
              <Badge variant="pending">{tHome("metricsWardsBadge")}</Badge>
            </CardContent>
          </Card>
        ) : (
          <Card className="h-full overflow-hidden">
            <CardHeader>
              <CardTitle>{tHome("tabUpdates")}</CardTitle>
              <CardDescription>{tHome("updatesDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Badge variant="outline">{tHome("updatesBadge1")}</Badge>
              <Badge variant="secondary">{tHome("updatesBadge2")}</Badge>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
