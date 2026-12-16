"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ClipboardCheck,
  ExternalLink,
  LogOut,
  MonitorSmartphone,
  Pencil,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  Wrench,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { DpdpPrivacyCard } from "@/components/kyc/DpdpPrivacyCard";
import { KycVerificationCard } from "@/components/kyc/KycVerificationCard";
import { AvatarCircle } from "@/components/profile/AvatarCircle";
import { ProfileEditCard } from "@/components/profile/ProfileEditCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Link } from "@/i18n/routing";
import { fetchSessions, logoutSession, revokeSession } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";

export default function ProfilePage() {
  const tNav = useTranslations("nav");
  const tAuth = useTranslations("auth");
  const tKyc = useTranslations("kyc");
  const tAdmin = useTranslations("admin");
  const tPub = useTranslations("publicProfile");
  const tPages = useTranslations("pages");
  const queryClient = useQueryClient();

  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const clearAuth = useAuthStore((s) => s.clearAuth);
  const [activeTab, setActiveTab] = React.useState<"sessions" | "edit" | "kyc" | "privacy">(
    "sessions"
  );

  const { data: sessions = [], refetch: refetchSessions } = useQuery({
    queryKey: ["auth-sessions", user?.id],
    queryFn: fetchSessions,
    enabled: Boolean(accessToken),
  });

  const handleLogout = async () => {
    await logoutSession();
    clearAuth();
    queryClient.removeQueries({ queryKey: ["auth-sessions"] });
  };

  const handleRevoke = async (sid: string, isCurrent: boolean) => {
    await revokeSession(sid);
    if (isCurrent) {
      clearAuth();
      queryClient.removeQueries({ queryKey: ["auth-sessions"] });
    } else {
      await refetchSessions();
    }
  };

  if (!user) {
    return (
      <div className="flex h-full items-center justify-center overflow-hidden">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-primary" />
              {tAuth("signedOutTitle")}
            </CardTitle>
            <CardDescription>{tAuth("signedOutDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Badge variant="default">{tPages("profileBadge1")}</Badge>
              <Badge variant="resolved">{tPages("profileBadge2")}</Badge>
            </div>
            <Link href="/auth" className="block">
              <Button className="w-full" data-testid="profile-signin-cta">
                {tAuth("signInCta")}
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden">
      <Card className="shrink-0">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <AvatarCircle fullName={user.full_name} avatarUrl={user.avatar_url} size="sm" />
              <div className="min-w-0">
                <CardTitle data-testid="profile-fullname">{user.full_name}</CardTitle>
                <CardDescription data-testid="profile-username">
                  @{user.username} · {user.city_code || "ALL"} · {user.phone_masked || user.email}
                </CardDescription>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="secondary" data-testid="profile-role">
                {user.role}
              </Badge>
              <Badge
                variant={user.account_state === "approved" ? "resolved" : "pending"}
                data-testid="profile-account-state"
              >
                {user.account_state === "approved"
                  ? tAuth("statusApproved")
                  : tAuth("statusPending")}
              </Badge>
              {(user.role === "dept_officer" ||
                user.role === "admin" ||
                user.role === "super_admin") && (
                <Link href="/operations">
                  <Button size="sm" variant="default" data-testid="profile-operations-link">
                    <Wrench className="h-3.5 w-3.5" />
                    {tNav("operations")}
                  </Button>
                </Link>
              )}
              {(user.role === "worker" ||
                user.role === "admin" ||
                user.role === "super_admin") && (
                <Link href="/worker">
                  <Button size="sm" variant="default" data-testid="profile-worker-link">
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    {tNav("worker")}
                  </Button>
                </Link>
              )}
              {(user.role === "admin" || user.role === "super_admin") && (
                <Link href="/admin">
                  <Button size="sm" variant="default" data-testid="profile-admin-link">
                    <Shield className="h-3.5 w-3.5" />
                    {tAdmin("navLabel")}
                  </Button>
                </Link>
              )}
              <Link href={`/u/${user.username}`}>
                <Button size="sm" variant="outline" data-testid="profile-public-link">
                  <ExternalLink className="h-3.5 w-3.5" />
                  {tPub("viewPublicCta")}
                </Button>
              </Link>
              <Button
                variant="outline"
                size="sm"
                onClick={handleLogout}
                data-testid="profile-logout-btn"
              >
                <LogOut className="h-3.5 w-3.5" />
                {tAuth("signOutBtn")}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-2 pt-0">
          {user.account_state !== "approved" && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
              <span>{tAuth("pendingNotice")}</span>
              <Link href="/kyc">
                <Button size="sm" variant="default" data-testid="profile-verify-kyc-cta">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {tKyc("verifyIdentityCta")}
                </Button>
              </Link>
            </div>
          )}
          <div className="flex flex-wrap gap-1.5 pt-1">
            <Button
              type="button"
              size="sm"
              variant={activeTab === "sessions" ? "default" : "outline"}
              onClick={() => setActiveTab("sessions")}
              data-testid="profile-tab-sessions"
            >
              <MonitorSmartphone className="h-3.5 w-3.5" />
              {tKyc("profileTabSessions")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={activeTab === "edit" ? "default" : "outline"}
              onClick={() => setActiveTab("edit")}
              data-testid="profile-tab-edit"
            >
              <Pencil className="h-3.5 w-3.5" />
              {tPub("tabEdit")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={activeTab === "kyc" ? "default" : "outline"}
              onClick={() => setActiveTab("kyc")}
              data-testid="profile-tab-kyc"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {tKyc("profileTabKyc")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={activeTab === "privacy" ? "default" : "outline"}
              onClick={() => setActiveTab("privacy")}
              data-testid="profile-tab-privacy"
            >
              <Shield className="h-3.5 w-3.5" />
              {tKyc("profileTabPrivacy")}
            </Button>
          </div>
        </CardContent>
      </Card>

      {activeTab === "sessions" ? (
        <Card className="flex flex-1 min-h-0 flex-col overflow-hidden">
          <CardHeader className="shrink-0 pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <MonitorSmartphone className="h-4 w-4 text-primary" />
              {tNav("profile")} — {tAuth("sessionsTitle")}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex-1 min-h-0 space-y-2 overflow-y-auto">
            {sessions.map((s) => (
              <div
                key={s.id}
                data-testid="session-row"
                className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-xs font-semibold">{s.device_info}</p>
                    {s.is_current && <Badge variant="default">{tAuth("currentSession")}</Badge>}
                    {s.revoked_at && <Badge variant="danger">{tAuth("revokedSession")}</Badge>}
                  </div>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {new Date(s.created_at).toLocaleString()}
                  </p>
                </div>
                {!s.revoked_at && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleRevoke(s.id, s.is_current)}
                    data-testid={`revoke-session-${s.id}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {tAuth("revokeBtn")}
                  </Button>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : activeTab === "edit" ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ProfileEditCard />
        </div>
      ) : activeTab === "kyc" ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <KycVerificationCard />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <DpdpPrivacyCard />
        </div>
      )}
    </div>
  );
}
