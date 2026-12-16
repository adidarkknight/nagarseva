"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, Clock, Droplets, Plus } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getShellMessages } from "@/lib/shell-strings";
import { useShellStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type HomeTab = "overview" | "metrics" | "updates";

export default function HomePage() {
  const t = getShellMessages();
  const [activeTab, setActiveTab] = React.useState<HomeTab>("overview");
  const showSkeletons = useShellStore((s) => s.showSkeletons);
  const setShowSkeletons = useShellStore((s) => s.setShowSkeletons);

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden">
      {/* Compact Tab Header */}
      <div className="flex shrink-0 items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Home sections"
          className="inline-flex rounded-xl border border-border bg-muted/60 p-1"
        >
          {(
            [
              ["overview", t.home.tabOverview],
              ["metrics", t.home.tabMetrics],
              ["updates", t.home.tabUpdates],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activeTab === key}
              onClick={() => setActiveTab(key)}
              className={cn(
                "min-h-[36px] rounded-lg px-3 text-xs font-medium transition-colors",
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
          {t.actions.toggleSkeleton}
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
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base sm:text-lg">{t.home.heroTitle}</CardTitle>
                  <Badge variant="secondary">{t.shell.cityLabel}</Badge>
                </div>
                <CardDescription className="text-xs sm:text-sm">{t.home.heroDesc}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Link href="/file">
                  <Button size="sm">
                    <Plus className="h-4 w-4" />
                    {t.home.quickFile}
                  </Button>
                </Link>
                <Link href="/water">
                  <Button variant="secondary" size="sm">
                    <Droplets className="h-4 w-4" />
                    {t.home.quickWater}
                  </Button>
                </Link>
              </CardContent>
            </Card>

            <div className="grid shrink-0 grid-cols-3 gap-2 sm:gap-3">
              <Card className="p-3">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <CheckCircle2 className="h-3.5 w-3.5 text-civic-resolved shrink-0" />
                  <span className="truncate">{t.home.statResolved}</span>
                </div>
                <p className="mt-1 text-lg font-bold sm:text-2xl">1,284</p>
              </Card>
              <Card className="p-3">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Clock className="h-3.5 w-3.5 text-civic-pending shrink-0" />
                  <span className="truncate">{t.home.statPending}</span>
                </div>
                <p className="mt-1 text-lg font-bold sm:text-2xl">142</p>
              </Card>
              <Card className="p-3">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Droplets className="h-3.5 w-3.5 text-civic-teal shrink-0" />
                  <span className="truncate">{t.home.statTankers}</span>
                </div>
                <p className="mt-1 text-lg font-bold sm:text-2xl">48k L</p>
              </Card>
            </div>
          </div>
        ) : activeTab === "metrics" ? (
          <Card className="h-full overflow-hidden">
            <CardHeader>
              <CardTitle>{t.home.tabMetrics}</CardTitle>
              <CardDescription>Live aggregated transparency charts activate in T-038.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Badge variant="resolved">SLA Compliance: 91%</Badge>
              <Badge variant="pending">Active Water Wards: 4</Badge>
            </CardContent>
          </Card>
        ) : (
          <Card className="h-full overflow-hidden">
            <CardHeader>
              <CardTitle>{t.home.tabUpdates}</CardTitle>
              <CardDescription>Schemes, municipal notices & daily city briefings activate in T-037.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Badge variant="outline">Glance Feed Ready</Badge>
              <Badge variant="secondary">8 Languages Ready (T-004)</Badge>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
