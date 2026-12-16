"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ClipboardList,
  Eye,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Link } from "@/i18n/routing";
import {
  type AdminUserSummary,
  ApiError,
  type AppConfigItem,
  approveAdminUser,
  fetchAdminAuditLogs,
  fetchAdminConfig,
  fetchAdminQueue,
  fetchAdminUsers,
  fetchKycDocumentBlob,
  moderateAdminUser,
  rejectAdminUser,
  type RejectionReasonCode,
  updateAdminConfig,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";

type AdminTab = "queue" | "users" | "audit" | "config";

export function AdminDashboard() {
  const tAdmin = useTranslations("admin");
  const tAuth = useTranslations("auth");
  const queryClient = useQueryClient();

  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const isAuthorized = Boolean(
    user && (user.role === "admin" || user.role === "super_admin")
  );
  const isSuperAdmin = user?.role === "super_admin";

  const [tab, setTab] = React.useState<AdminTab>("queue");
  const [cityFilter, setCityFilter] = React.useState<string>(
    isSuperAdmin ? "ALL" : user?.city_code || "IND"
  );
  const [roleFilter, setRoleFilter] = React.useState<string>("all");
  const [stateFilter, setStateFilter] = React.useState<string>("all");
  const [searchText, setSearchText] = React.useState<string>("");
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );
  const [busyId, setBusyId] = React.useState<string | null>(null);

  // Reject modal state
  const [rejectTarget, setRejectTarget] = React.useState<AdminUserSummary | null>(null);
  const [reasonCode, setReasonCode] = React.useState<RejectionReasonCode>("id_blurry");
  const [reasonNote, setReasonNote] = React.useState<string>("");

  // Decrypted document preview modal
  const [docPreview, setDocPreview] = React.useState<{
    blobUrl: string;
    mimeType: string;
    title: string;
  } | null>(null);

  // Config JSON draft per key
  const [configDrafts, setConfigDrafts] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    if (user?.role === "admin" && user.city_code) {
      setCityFilter(user.city_code);
    }
  }, [user]);

  const effectiveCityParam = isSuperAdmin ? cityFilter : undefined;

  const { data: queueData, refetch: refetchQueue } = useQuery({
    queryKey: ["admin-queue", effectiveCityParam, roleFilter, searchText],
    queryFn: () =>
      fetchAdminQueue({
        cityCode: effectiveCityParam,
        role: roleFilter,
        q: searchText || undefined,
      }),
    enabled: Boolean(accessToken && isAuthorized),
  });

  const { data: usersData, refetch: refetchUsers } = useQuery({
    queryKey: ["admin-users", effectiveCityParam, roleFilter, stateFilter, searchText],
    queryFn: () =>
      fetchAdminUsers({
        cityCode: effectiveCityParam,
        role: roleFilter,
        accountState: stateFilter,
        q: searchText || undefined,
      }),
    enabled: Boolean(accessToken && isAuthorized && tab === "users"),
  });

  const { data: auditData, refetch: refetchAudit } = useQuery({
    queryKey: ["admin-audit", effectiveCityParam],
    queryFn: () => fetchAdminAuditLogs(effectiveCityParam),
    enabled: Boolean(accessToken && isAuthorized && tab === "audit"),
  });

  const { data: configItems = [], refetch: refetchConfig } = useQuery({
    queryKey: ["admin-config", effectiveCityParam],
    queryFn: () => fetchAdminConfig(effectiveCityParam),
    enabled: Boolean(accessToken && isAuthorized && tab === "config"),
  });

  React.useEffect(() => {
    if (!configItems.length) return;
    setConfigDrafts((prev) => {
      const next = { ...prev };
      for (const item of configItems) {
        if (!(item.key in next)) {
          next[item.key] = JSON.stringify(item.value, null, 2);
        }
      }
      return next;
    });
  }, [configItems]);

  const closeDocPreview = () => {
    if (docPreview?.blobUrl) {
      URL.revokeObjectURL(docPreview.blobUrl);
    }
    setDocPreview(null);
  };

  const refreshAllAdminQueries = async () => {
    await Promise.all([
      refetchQueue(),
      queryClient.invalidateQueries({ queryKey: ["admin-users"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-audit"] }),
    ]);
  };

  const handleApprove = async (target: AdminUserSummary) => {
    setFeedback(null);
    setBusyId(target.id);
    try {
      const res = await approveAdminUser(target.id);
      setFeedback({ type: "ok", text: `${target.full_name} — ${res.message}` });
      await refreshAllAdminQueries();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.detail : String(err),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setFeedback(null);
    setBusyId(rejectTarget.id);
    try {
      const res = await rejectAdminUser(rejectTarget.id, reasonCode, reasonNote);
      setFeedback({ type: "ok", text: `${rejectTarget.full_name} — ${res.message}` });
      setRejectTarget(null);
      setReasonNote("");
      await refreshAllAdminQueries();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.detail : String(err),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handlePreviewDoc = async (target: AdminUserSummary) => {
    if (!target.latest_kyc) return;
    setFeedback(null);
    setBusyId(target.latest_kyc.id);
    try {
      const { blobUrl, mimeType } = await fetchKycDocumentBlob(target.latest_kyc.id);
      setDocPreview({
        blobUrl,
        mimeType,
        title: `${target.full_name} (@${target.username}) · ****${target.latest_kyc.doc_last4 || "----"}`,
      });
      await refetchAudit();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.detail : String(err),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleModerate = async (
    target: AdminUserSummary,
    action: "suspend" | "restore" | "deactivate"
  ) => {
    setFeedback(null);
    setBusyId(target.id);
    try {
      const res = await moderateAdminUser(target.id, action);
      setFeedback({ type: "ok", text: `${target.username}: ${res.account_state}` });
      await Promise.all([refetchUsers(), refetchQueue(), refetchAudit()]);
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.detail : String(err),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveConfig = async (item: AppConfigItem) => {
    setFeedback(null);
    setBusyId(item.key);
    try {
      const parsed = JSON.parse(configDrafts[item.key] || "{}") as Record<string, unknown>;
      await updateAdminConfig(item.key, {
        value: parsed,
        description: item.description,
        city_code: item.city_code ?? undefined,
      });
      setFeedback({ type: "ok", text: tAdmin("configSaved", { key: item.key }) });
      await Promise.all([refetchConfig(), refetchAudit()]);
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.detail : String(err),
      });
    } finally {
      setBusyId(null);
    }
  };

  if (!isAuthorized) {
    return (
      <div className="flex h-full items-center justify-center overflow-hidden">
        <Card className="w-full max-w-md" data-testid="admin-access-denied">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldAlert className="h-5 w-5 text-primary" />
              {tAdmin("accessDeniedTitle")}
            </CardTitle>
            <CardDescription>{tAdmin("accessDeniedDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/auth" className="block">
              <Button className="w-full" data-testid="admin-signin-cta">
                {tAuth("signInCta")}
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const queueItems = queueData?.items ?? [];
  const queueTotal = queueData?.total ?? 0;

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden">
      <Card className="shrink-0">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Shield className="h-4 w-4 text-primary" />
                {tAdmin("title")}
              </CardTitle>
              <CardDescription className="text-xs">{tAdmin("subtitle")}</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isSuperAdmin ? (
                <select
                  aria-label="City filter"
                  data-testid="admin-city-filter"
                  value={cityFilter}
                  onChange={(e) => setCityFilter(e.target.value)}
                  className="h-9 rounded-xl border border-input bg-background px-2.5 text-xs font-medium"
                >
                  <option value="ALL">{tAdmin("cityAllOption")}</option>
                  <option value="IND">Indore (IND)</option>
                  <option value="BPL">Bhopal (BPL)</option>
                  <option value="MUM">Mumbai (MUM)</option>
                  <option value="DEL">Delhi (DEL)</option>
                </select>
              ) : (
                <Badge variant="secondary" data-testid="admin-scope-badge">
                  {tAdmin("scopeCity", { city: user?.city_code || "IND" })}
                </Badge>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-2 pt-0">
          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={tab === "queue" ? "default" : "outline"}
              onClick={() => setTab("queue")}
              data-testid="admin-tab-queue"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {tAdmin("tabQueue", { count: queueTotal })}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={tab === "users" ? "default" : "outline"}
              onClick={() => setTab("users")}
              data-testid="admin-tab-users"
            >
              <Users className="h-3.5 w-3.5" />
              {tAdmin("tabUsers")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={tab === "audit" ? "default" : "outline"}
              onClick={() => setTab("audit")}
              data-testid="admin-tab-audit"
            >
              <ClipboardList className="h-3.5 w-3.5" />
              {tAdmin("tabAudit")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={tab === "config" ? "default" : "outline"}
              onClick={() => setTab("config")}
              data-testid="admin-tab-config"
            >
              <Settings className="h-3.5 w-3.5" />
              {tAdmin("tabConfig")}
            </Button>
          </div>

          {feedback && (
            <div
              data-testid="admin-feedback"
              className={
                feedback.type === "ok"
                  ? "rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-900 dark:text-emerald-200"
                  : "rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs text-red-800 dark:text-red-200"
              }
            >
              {feedback.text}
            </div>
          )}
        </CardContent>
      </Card>

      {(tab === "queue" || tab === "users") && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              data-testid="admin-search-input"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={tAdmin("searchPlaceholder")}
              className="pl-9"
            />
          </div>
          <select
            data-testid="admin-role-filter"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="min-h-[40px] rounded-xl border border-input bg-background px-3 py-2 text-xs font-medium leading-snug"
          >
            <option value="all">{tAdmin("filterRoleAll")}</option>
            <option value="citizen">{tAdmin("filterCitizen")}</option>
            <option value="worker">{tAdmin("filterWorker")}</option>
          </select>
          {tab === "users" && (
            <select
              data-testid="admin-state-filter"
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
              className="min-h-[40px] rounded-xl border border-input bg-background px-3 py-2 text-xs font-medium leading-snug"
            >
              <option value="all">{tAdmin("filterStateAll")}</option>
              <option value="pending_verification">pending_verification</option>
              <option value="approved">approved</option>
              <option value="rejected">rejected</option>
              <option value="suspended">suspended</option>
              <option value="deactivated">deactivated</option>
            </select>
          )}
        </div>
      )}

      <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <CardContent className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pt-4">
          {tab === "queue" &&
            (!queueItems.length ? (
              <p className="py-6 text-center text-xs text-muted-foreground" data-testid="admin-queue-empty">
                {tAdmin("queueEmpty")}
              </p>
            ) : (
              queueItems.map((item) => (
                <div
                  key={item.id}
                  data-testid="admin-queue-row"
                  className="flex flex-col gap-2 rounded-xl border border-border bg-muted/25 p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-semibold">{item.full_name}</span>
                      <span className="text-xs text-muted-foreground">@{item.username}</span>
                      <Badge variant="secondary">{item.role}</Badge>
                      {item.city_code && <Badge variant="outline">{item.city_code}</Badge>}
                      <Badge variant="outline">{item.preferred_language.toUpperCase()}</Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {item.phone_masked || item.email}
                      {item.ward_name ? ` · Ward ${item.ward_number} (${item.ward_name})` : ""}
                      {item.department_name ? ` · ${item.department_name}` : ""}
                      {item.employee_id ? ` · ${tAdmin("employeeLabel", { id: item.employee_id })}` : ""}
                    </p>
                    {item.latest_kyc && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="pending">
                          {tAdmin("kycBadgePrefix", {
                            doc: item.latest_kyc.doc_type.toUpperCase(),
                            last4: item.latest_kyc.doc_last4 || "----",
                            status: item.latest_kyc.status,
                          })}
                        </Badge>
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {item.latest_kyc?.has_document && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === item.latest_kyc.id}
                        onClick={() => handlePreviewDoc(item)}
                        data-testid={`preview-doc-${item.username}`}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {tAdmin("previewDocBtn")}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      disabled={busyId === item.id}
                      onClick={() => handleApprove(item)}
                      data-testid={`approve-user-${item.username}`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {tAdmin("approveBtn")}
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={busyId === item.id}
                      onClick={() => {
                        setRejectTarget(item);
                        setReasonCode("id_blurry");
                        setReasonNote("");
                      }}
                      data-testid={`reject-user-${item.username}`}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      {tAdmin("rejectBtn")}
                    </Button>
                  </div>
                </div>
              ))
            ))}

          {tab === "users" &&
            (usersData?.items ?? []).map((u) => (
              <div
                key={u.id}
                data-testid="admin-user-row"
                className="flex flex-col gap-2 rounded-xl border border-border bg-muted/25 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-semibold">{u.full_name}</span>
                    <span className="text-xs text-muted-foreground">@{u.username}</span>
                    <Badge variant="secondary">{u.role}</Badge>
                    <Badge
                      variant={
                        u.account_state === "approved"
                          ? "resolved"
                          : u.account_state === "suspended" || u.account_state === "rejected"
                            ? "danger"
                            : "pending"
                      }
                    >
                      {u.account_state}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {u.city_code || "ALL"} · {u.phone_masked || u.email} · {u.preferred_language}
                  </p>
                </div>
                {u.id !== user?.id && u.role !== "super_admin" && (
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {u.account_state !== "suspended" && u.account_state !== "deactivated" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === u.id}
                        onClick={() => handleModerate(u, "suspend")}
                        data-testid={`suspend-user-${u.username}`}
                      >
                        {tAdmin("suspendBtn")}
                      </Button>
                    )}
                    {(u.account_state === "suspended" || u.account_state === "rejected") && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === u.id}
                        onClick={() => handleModerate(u, "restore")}
                        data-testid={`restore-user-${u.username}`}
                      >
                        {tAdmin("restoreBtn")}
                      </Button>
                    )}
                    {u.account_state !== "deactivated" && (
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={busyId === u.id}
                        onClick={() => handleModerate(u, "deactivate")}
                        data-testid={`deactivate-user-${u.username}`}
                      >
                        {tAdmin("deactivateBtn")}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ))}

          {tab === "audit" &&
            (!(auditData?.items ?? []).length ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                {tAdmin("auditEmpty")}
              </p>
            ) : (
              (auditData?.items ?? []).map((entry) => (
                <div
                  key={entry.id}
                  data-testid="admin-audit-row"
                  className="rounded-xl border border-border bg-muted/25 px-3 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="default">{entry.action}</Badge>
                      <span className="font-medium">@{entry.actor_username || "system"}</span>
                      {entry.city_code && <Badge variant="outline">{entry.city_code}</Badge>}
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      {new Date(entry.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-[11px] text-muted-foreground">
                    {entry.target_type}: {JSON.stringify(entry.details)}
                  </p>
                </div>
              ))
            ))}

          {tab === "config" &&
            (!configItems.length ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                {tAdmin("configEmpty")}
              </p>
            ) : (
              configItems.map((cfg) => (
                <div
                  key={`${cfg.key}-${cfg.city_code || "global"}`}
                  data-testid="admin-config-row"
                  className="space-y-2 rounded-xl border border-border bg-muted/25 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold">{cfg.key}</p>
                      <p className="text-[11px] text-muted-foreground">{cfg.description}</p>
                    </div>
                    <Badge variant="outline">{cfg.city_code || "GLOBAL"}</Badge>
                  </div>
                  <textarea
                    rows={3}
                    value={configDrafts[cfg.key] ?? JSON.stringify(cfg.value, null, 2)}
                    onChange={(e) =>
                      setConfigDrafts((prev) => ({ ...prev, [cfg.key]: e.target.value }))
                    }
                    className="w-full rounded-xl border border-input bg-background p-2 font-mono text-xs"
                  />
                  <Button
                    size="sm"
                    disabled={busyId === cfg.key}
                    onClick={() => handleSaveConfig(cfg)}
                    data-testid={`save-config-${cfg.key}`}
                  >
                    {tAdmin("configSaveBtn")}
                  </Button>
                </div>
              ))
            ))}
        </CardContent>
      </Card>

      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <Card className="w-full max-w-md">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm">
                  {tAdmin("rejectModalTitle", { name: rejectTarget.full_name })}
                </CardTitle>
                <Button size="icon" variant="ghost" onClick={() => setRejectTarget(null)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleConfirmReject} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium" htmlFor="reject-reason-select">
                    {tAdmin("reasonLabel")}
                  </label>
                  <select
                    id="reject-reason-select"
                    data-testid="reject-reason-select"
                    value={reasonCode}
                    onChange={(e) => setReasonCode(e.target.value as RejectionReasonCode)}
                    className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
                  >
                    <option value="id_blurry">{tAdmin("reasonIdBlurry")}</option>
                    <option value="name_mismatch">{tAdmin("reasonNameMismatch")}</option>
                    <option value="doc_expired">{tAdmin("reasonDocExpired")}</option>
                    <option value="employee_id_invalid">{tAdmin("reasonEmployeeInvalid")}</option>
                    <option value="incomplete_info">{tAdmin("reasonIncomplete")}</option>
                    <option value="custom">{tAdmin("reasonCustom")}</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium" htmlFor="reject-note-input">
                    {tAdmin("reasonNoteLabel")}
                  </label>
                  <Input
                    id="reject-note-input"
                    data-testid="reject-note-input"
                    value={reasonNote}
                    onChange={(e) => setReasonNote(e.target.value)}
                    placeholder={tAdmin("reasonNotePlaceholder")}
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setRejectTarget(null)}>
                    {tAdmin("cancelBtn")}
                  </Button>
                  <Button
                    type="submit"
                    variant="destructive"
                    disabled={busyId === rejectTarget.id}
                    data-testid="confirm-reject-btn"
                  >
                    {tAdmin("confirmRejectBtn")}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {docPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <Card className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden">
            <CardHeader className="shrink-0 pb-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <CardTitle className="truncate text-sm">{tAdmin("docPreviewTitle")}</CardTitle>
                  <CardDescription className="truncate text-xs">{docPreview.title}</CardDescription>
                </div>
                <Button size="icon" variant="ghost" onClick={closeDocPreview} data-testid="close-doc-preview">
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="flex-1 overflow-auto">
              {docPreview.mimeType.startsWith("image/") ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={docPreview.blobUrl}
                  alt={docPreview.title}
                  data-testid="doc-preview-img"
                  className="mx-auto max-h-[60vh] rounded-xl border border-border object-contain"
                />
              ) : (
                <iframe
                  src={docPreview.blobUrl}
                  title={docPreview.title}
                  className="h-[60vh] w-full rounded-xl border border-border"
                />
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
