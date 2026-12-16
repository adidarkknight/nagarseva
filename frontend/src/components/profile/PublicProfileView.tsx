"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Award,
  BadgeCheck,
  CalendarDays,
  Check,
  Copy,
  Flame,
  Lock,
  MapPin,
  Pencil,
  Shield,
  Star,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { AvatarCircle } from "@/components/profile/AvatarCircle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Link } from "@/i18n/routing";
import { ApiError, fetchPublicProfile } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";

export function PublicProfileView({ username }: { username: string }) {
  const locale = useLocale();
  const tPub = useTranslations("publicProfile");
  const currentUser = useAuthStore((s) => s.user);
  const [copied, setCopied] = React.useState(false);

  const cleanUsername = decodeURIComponent(username).replace(/^@/, "");

  const {
    data: profile,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["public-profile", cleanUsername, locale],
    queryFn: () => fetchPublicProfile(cleanUsername, locale),
    retry: false,
  });

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-muted-foreground">@{cleanUsername}…</p>
      </div>
    );
  }

  if (error || !profile) {
    const is404 = error instanceof ApiError && error.status === 404;
    return (
      <div className="flex h-full items-center justify-center overflow-hidden">
        <Card className="w-full max-w-md" data-testid="public-profile-not-found">
          <CardHeader>
            <CardTitle className="text-base">{tPub("notFoundTitle")}</CardTitle>
            <CardDescription>
              {is404 ? tPub("notFoundDesc") : String(error)}
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const isOwn = currentUser?.username === profile.username;
  const badgeNameMap: Record<string, string> = {
    reporter: tPub("badgeReporter"),
    supporter: tPub("badgeSupporter"),
    streak: tPub("badgeStreak"),
    water_warrior: tPub("badgeWaterWarrior"),
  };

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden">
      <Card className="shrink-0">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <AvatarCircle
                fullName={profile.full_name}
                avatarUrl={profile.avatar_url}
                size="lg"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <CardTitle className="truncate text-lg" data-testid="public-profile-fullname">
                    {profile.full_name}
                  </CardTitle>
                  {profile.is_verified && (
                    <BadgeCheck
                      className="h-4 w-4 shrink-0 text-primary"
                      aria-label={tPub("verifiedBadge")}
                    />
                  )}
                </div>
                <CardDescription data-testid="public-profile-handle">
                  @{profile.username}
                </CardDescription>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <Badge variant="secondary">{profile.role}</Badge>
                  {profile.city_name && (
                    <Badge variant="outline">
                      <MapPin className="mr-1 h-3 w-3" />
                      {profile.city_name}
                      {profile.ward_number ? ` · W${profile.ward_number}` : ""}
                    </Badge>
                  )}
                  {profile.title_label && (
                    <Badge variant="default" data-testid="public-profile-title">
                      <Shield className="mr-1 h-3 w-3" />
                      {profile.title_label}
                    </Badge>
                  )}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleCopy}
                data-testid="public-profile-copy-btn"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? tPub("copiedBtn") : tPub("shareBtn")}
              </Button>
              {isOwn && (
                <Link href="/profile">
                  <Button size="sm" data-testid="public-profile-edit-cta">
                    <Pencil className="h-3.5 w-3.5" />
                    {tPub("editProfileCta")}
                  </Button>
                </Link>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-2 pt-0">
          <p className="text-sm text-foreground" data-testid="public-profile-bio">
            {profile.bio || (
              <span className="italic text-muted-foreground">{tPub("emptyBio")}</span>
            )}
          </p>
          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <CalendarDays className="h-3.5 w-3.5" />
            {tPub("joinedOn", {
              date: new Intl.DateTimeFormat(locale, {
                month: "short",
                year: "numeric",
              }).format(new Date(profile.joined_at)),
            })}
            {profile.department_name ? ` · ${profile.department_name}` : ""}
          </p>
        </CardContent>
      </Card>

      <div className="grid shrink-0 grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Card>
          <CardContent className="flex items-center gap-2.5 p-3">
            <Star className="h-4 w-4 shrink-0 text-amber-500" />
            <div className="min-w-0">
              <p className="text-base font-bold leading-none" data-testid="public-stat-points">
                {profile.total_points}
              </p>
              <p className="mt-1 truncate text-[11px] text-muted-foreground">
                {tPub("pointsLabel")}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-2.5 p-3">
            <Flame className="h-4 w-4 shrink-0 text-orange-500" />
            <div className="min-w-0">
              <p className="text-base font-bold leading-none" data-testid="public-stat-streak">
                {profile.current_streak}
              </p>
              <p className="mt-1 truncate text-[11px] text-muted-foreground">
                {tPub("streakLabel")}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <p className="text-base font-bold leading-none">{profile.stats.complaints_filed}</p>
            <p className="mt-1 truncate text-[11px] text-muted-foreground">
              {tPub("filedLabel")}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <p className="text-base font-bold leading-none">
              {profile.stats.complaints_resolved}
            </p>
            <p className="mt-1 truncate text-[11px] text-muted-foreground">
              {tPub("resolvedLabel")}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <CardHeader className="shrink-0 pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Award className="h-4 w-4 text-primary" />
            {tPub("badgesTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent className="min-h-0 flex-1 space-y-2.5 overflow-y-auto">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {profile.badges.map((b) => (
              <div
                key={b.code}
                data-testid="public-badge-card"
                className="flex items-center justify-between rounded-xl border border-border bg-muted/30 px-3 py-2"
              >
                <div>
                  <p className="text-xs font-semibold">{badgeNameMap[b.code] || b.code}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {tPub("badgeLocked", { progress: b.progress, target: b.target })}
                  </p>
                </div>
                <Badge variant="outline">{b.tier}</Badge>
              </div>
            ))}
          </div>
          <p className="flex items-center gap-1.5 rounded-xl border border-border bg-muted/20 px-3 py-2 text-[11px] text-muted-foreground">
            <Lock className="h-3.5 w-3.5 shrink-0 text-primary" />
            {tPub("privacyNote")}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
