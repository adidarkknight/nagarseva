"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Shield,
  Sparkles,
  UserCheck,
  Users,
  Wrench,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/routing";
import {
  addTeamMember,
  autoAssignComplaint,
  createCityTeam,
  fetchAssignmentCandidates,
  fetchCityTeams,
  fetchCityWorkers,
  fetchOfficerQueue,
  fetchSlaOverview,
  manualAssignComplaint,
  pauseComplaintSla,
  resumeComplaintSla,
  triggerAutoResolveSweep,
  triggerSlaSweep,
  type AssignmentCandidateItem,
  type ComplaintStage,
  type OfficerQueueItem,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { useShellStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type OpsTab = "queue" | "teams" | "sla";

const STAGE_BADGE_MAP: Record<ComplaintStage, "pending" | "default" | "resolved" | "danger"> = {
  submitted: "pending",
  verified: "default",
  assigned: "default",
  in_progress: "default",
  proof_uploaded: "default",
  citizen_verification: "default",
  resolved: "resolved",
  reopened: "danger",
  escalated: "danger",
};

function formatShortSla(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const diffMs = d.getTime() - Date.now();
  const hours = Math.round(diffMs / 3600000);
  if (hours <= 0) return "0h";
  if (hours < 48) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

export function OfficerConsole() {
  const locale = useLocale();
  const tOps = useTranslations("ops");
  const tActions = useTranslations("actions");
  const tDetail = useTranslations("detail");

  const stageLabel = React.useCallback(
    (st: ComplaintStage) => {
      const map: Record<ComplaintStage, string> = {
        submitted: tDetail("stageSubmitted"),
        verified: tDetail("stageVerified"),
        assigned: tDetail("stageAssigned"),
        in_progress: tDetail("stageInProgress"),
        proof_uploaded: tDetail("stageProofUploaded"),
        citizen_verification: tDetail("stageCitizenVerification"),
        resolved: tDetail("stageResolved"),
        reopened: tDetail("stageReopened"),
        escalated: tDetail("stageEscalated"),
      };
      return map[st] ?? st;
    },
    [tDetail]
  );
  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const cityCode = useShellStore((s) => s.cityCode);
  const queryClient = useQueryClient();

  const isStaff =
    Boolean(user) &&
    (user?.role === "dept_officer" || user?.role === "admin" || user?.role === "super_admin");
  const effectiveCity = cityCode || user?.city_code || "IND";

  const [tab, setTab] = React.useState<OpsTab>("queue");
  const [unassignedOnly, setUnassignedOnly] = React.useState(false);
  const [noticeMsg, setNoticeMsg] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [routingId, setRoutingId] = React.useState<string | null>(null);

  // Candidate modal state
  const [modalItem, setModalItem] = React.useState<OfficerQueueItem | null>(null);
  const [dispatchNote, setDispatchNote] = React.useState("");
  const [assigningWorkerId, setAssigningWorkerId] = React.useState<string | null>(null);

  // Team creation & member addition state
  const [showCreateTeam, setShowCreateTeam] = React.useState(false);
  const [teamCode, setTeamCode] = React.useState("");
  const [teamName, setTeamName] = React.useState("");
  const [teamDept, setTeamDept] = React.useState("WATER");
  const [creatingTeam, setCreatingTeam] = React.useState(false);
  const [memberPick, setMemberPick] = React.useState<Record<string, string>>({});
  const [addingMemberTeamId, setAddingMemberTeamId] = React.useState<string | null>(null);
  const [sweepingSla, setSweepingSla] = React.useState(false);
  const [autoResolving, setAutoResolving] = React.useState(false);
  const [pauseTargetId, setPauseTargetId] = React.useState<string | null>(null);
  const [pauseReasonInput, setPauseReasonInput] = React.useState("");
  const [savingPauseId, setSavingPauseId] = React.useState<string | null>(null);

  const {
    data: queueData,
    isLoading: queueLoading,
    refetch: refetchQueue,
  } = useQuery({
    queryKey: ["officer-queue", effectiveCity, unassignedOnly, locale],
    queryFn: () =>
      fetchOfficerQueue({ unassigned_only: unassignedOnly }, effectiveCity, locale),
    enabled: Boolean(accessToken) && isStaff,
  });

  const {
    data: teamsData = [],
    isLoading: teamsLoading,
    refetch: refetchTeams,
  } = useQuery({
    queryKey: ["officer-teams", effectiveCity, locale],
    queryFn: () => fetchCityTeams(effectiveCity, locale),
    enabled: Boolean(accessToken) && isStaff,
  });

  const {
    data: rosterData = [],
    isLoading: rosterLoading,
    refetch: refetchWorkers,
  } = useQuery({
    queryKey: ["city-workers", effectiveCity, locale],
    queryFn: () => fetchCityWorkers(effectiveCity, locale),
    enabled: Boolean(accessToken) && isStaff,
  });

  const { data: candidates = [], isLoading: candidatesLoading } = useQuery<
    AssignmentCandidateItem[]
  >({
    queryKey: ["assignment-candidates", modalItem?.complaint_id, effectiveCity, locale],
    queryFn: () =>
      fetchAssignmentCandidates(modalItem!.complaint_id, effectiveCity, locale),
    enabled: Boolean(accessToken) && isStaff && Boolean(modalItem?.complaint_id),
  });

  const {
    data: slaData,
    isLoading: slaLoading,
    refetch: refetchSla,
  } = useQuery({
    queryKey: ["sla-overview", effectiveCity, locale],
    queryFn: () => fetchSlaOverview(effectiveCity, locale),
    enabled: Boolean(accessToken) && isStaff,
  });

  const refreshAll = React.useCallback(async () => {
    await Promise.all([refetchQueue(), refetchTeams(), refetchWorkers(), refetchSla()]);
  }, [refetchQueue, refetchTeams, refetchWorkers, refetchSla]);

  const handleRunSlaSweep = async () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    setSweepingSla(true);
    try {
      const res = await triggerSlaSweep(effectiveCity, locale);
      setNoticeMsg(
        tOps("sla.sweepResult", {
          checked: res.checked_count,
          reminders: res.reminders_sent,
          escalations: res.escalations_triggered,
        })
      );
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to run SLA sweep");
    } finally {
      setSweepingSla(false);
    }
  };

  const handleAutoResolveSweep = async () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    setAutoResolving(true);
    try {
      const res = await triggerAutoResolveSweep(effectiveCity, locale);
      setNoticeMsg(
        tOps("sla.autoResolveResult", {
          checked: res.checked_count,
          resolved: res.auto_resolved_count,
        })
      );
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to auto-resolve");
    } finally {
      setAutoResolving(false);
    }
  };

  const handlePauseSla = async (complaintId: string, ticketId: string) => {
    if (pauseReasonInput.trim().length < 4) return;
    setErrorMsg(null);
    setNoticeMsg(null);
    setSavingPauseId(complaintId);
    try {
      await pauseComplaintSla(complaintId, pauseReasonInput.trim(), effectiveCity, locale);
      setNoticeMsg(tOps("sla.pauseSuccess", { ticketId }));
      setPauseTargetId(null);
      setPauseReasonInput("");
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to pause SLA");
    } finally {
      setSavingPauseId(null);
    }
  };

  const handleResumeSla = async (complaintId: string, ticketId: string) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    setSavingPauseId(complaintId);
    try {
      await resumeComplaintSla(complaintId, undefined, effectiveCity, locale);
      setNoticeMsg(tOps("sla.resumeSuccess", { ticketId }));
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to resume SLA");
    } finally {
      setSavingPauseId(null);
    }
  };

  const handleAutoAssign = async (item: OfficerQueueItem) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    setRoutingId(item.complaint_id);
    try {
      const res = await autoAssignComplaint(item.complaint_id, effectiveCity, locale);
      setNoticeMsg(
        tOps("queue.autoSuccess", {
          name: res.assignment.worker_full_name || res.assignment.worker_username || "",
          team: res.assignment.team_name || tOps("queue.noTeam"),
        })
      );
      await refreshAll();
      await queryClient.invalidateQueries({ queryKey: ["complaints-feed"] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to auto-assign");
    } finally {
      setRoutingId(null);
    }
  };

  const handleManualAssign = async (cand: AssignmentCandidateItem) => {
    if (!modalItem) return;
    setErrorMsg(null);
    setNoticeMsg(null);
    setAssigningWorkerId(cand.worker.user_id);
    try {
      const res = await manualAssignComplaint(
        {
          complaint_id: modalItem.complaint_id,
          worker_user_id: cand.worker.user_id,
          team_id: cand.team_id || undefined,
          note: dispatchNote.trim() || undefined,
        },
        effectiveCity,
        locale
      );
      setNoticeMsg(
        tOps("queue.manualSuccess", {
          name: res.assignment.worker_full_name || res.assignment.worker_username || "",
        })
      );
      setModalItem(null);
      setDispatchNote("");
      await refreshAll();
      await queryClient.invalidateQueries({ queryKey: ["complaints-feed"] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to assign worker");
    } finally {
      setAssigningWorkerId(null);
    }
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamCode.trim() || !teamName.trim()) return;
    setErrorMsg(null);
    setNoticeMsg(null);
    setCreatingTeam(true);
    try {
      const created = await createCityTeam(
        {
          code: teamCode.trim().toUpperCase(),
          name: teamName.trim(),
          department_code: teamDept.trim().toUpperCase() || undefined,
        },
        effectiveCity,
        locale
      );
      setNoticeMsg(tOps("teams.createSuccess", { name: created.name }));
      setTeamCode("");
      setTeamName("");
      setShowCreateTeam(false);
      await refetchTeams();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to create team");
    } finally {
      setCreatingTeam(false);
    }
  };

  const handleAddMember = async (teamId: string, teamLabel: string) => {
    const workerId = memberPick[teamId];
    if (!workerId) return;
    setErrorMsg(null);
    setNoticeMsg(null);
    setAddingMemberTeamId(teamId);
    try {
      await addTeamMember(teamId, { worker_user_id: workerId, role_in_team: "member" }, effectiveCity, locale);
      setNoticeMsg(tOps("teams.addedMemberSuccess", { team: teamLabel }));
      setMemberPick((prev) => ({ ...prev, [teamId]: "" }));
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to add member");
    } finally {
      setAddingMemberTeamId(null);
    }
  };

  if (!isStaff) {
    return (
      <div className="flex h-full items-center justify-center overflow-hidden p-2">
        <Card className="w-full max-w-md" data-testid="ops-auth-required">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Shield className="h-5 w-5 text-primary" />
              {tOps("signInTitle")}
            </CardTitle>
            <CardDescription>{tOps("signInDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/auth" className="block">
              <Button className="min-h-[44px] w-full">{tOps("signInBtn")}</Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden" data-testid="ops-console">
      {/* Header Card */}
      <Card className="shrink-0">
        <CardHeader className="pb-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                <Wrench className="h-4 w-4 shrink-0 text-primary" />
                <span className="truncate">{tOps("title")}</span>
                <Badge variant="default" data-testid="ops-city-badge">
                  {effectiveCity}
                </Badge>
              </CardTitle>
              <CardDescription className="truncate text-xs">
                {tOps("subtitle")}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refreshAll()}
                data-testid="ops-refresh-btn"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{tOps("refreshBtn")}</span>
              </Button>
            </div>
          </div>

          {/* Sub-navigation Tabs + Queue Filter */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
            <div
              role="tablist"
              className="inline-flex rounded-xl border border-border bg-muted/60 p-1"
            >
              {(
                [
                  ["queue", tOps("tabs.queue")],
                  ["teams", tOps("tabs.teams")],
                  ["sla", tOps("tabs.sla")],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  data-testid={`ops-tab-${key}`}
                  onClick={() => setTab(key)}
                  className={cn(
                    "min-h-[34px] rounded-lg px-3 text-xs font-medium transition-colors",
                    tab === key
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            {tab === "queue" ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={unassignedOnly ? "default" : "outline"}
                  onClick={() => setUnassignedOnly((v) => !v)}
                  data-testid="ops-unassigned-filter"
                  className="h-8 text-xs"
                >
                  {unassignedOnly ? tOps("filter.unassignedOnly") : tOps("filter.allOpen")}
                </Button>
                {queueData && (
                  <>
                    <Badge variant="secondary" data-testid="ops-open-count">
                      {tOps("stats.openCount", { count: queueData.total })}
                    </Badge>
                    <Badge variant="pending" data-testid="ops-unassigned-count">
                      {tOps("stats.unassignedCount", { count: queueData.unassigned_count })}
                    </Badge>
                  </>
                )}
              </div>
            ) : tab === "teams" ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="secondary">
                  {tOps("stats.teamsCount", { count: teamsData.length })}
                </Badge>
                <Badge variant="default">
                  {tOps("stats.workersCount", { count: rosterData.length })}
                </Badge>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="default"
                  disabled={sweepingSla}
                  onClick={() => void handleRunSlaSweep()}
                  data-testid="ops-sla-sweep-btn"
                  className="h-8 text-xs"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {sweepingSla ? tOps("sla.sweepingBtn") : tOps("sla.sweepBtn")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={autoResolving}
                  onClick={() => void handleAutoResolveSweep()}
                  data-testid="ops-sla-auto-resolve-btn"
                  className="h-8 text-xs"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {tOps("sla.autoResolveBtn")}
                </Button>
                {slaData && (
                  <>
                    <Badge variant="resolved">
                      {tOps("sla.onTrack", { count: slaData.on_track_count })}
                    </Badge>
                    <Badge variant="pending">
                      {tOps("sla.atRisk", { count: slaData.at_risk_count })}
                    </Badge>
                    <Badge variant="danger">
                      {tOps("sla.breached", { count: slaData.breached_count })}
                    </Badge>
                    <Badge variant="outline">
                      {tOps("sla.paused", { count: slaData.paused_count })}
                    </Badge>
                  </>
                )}
              </div>
            )}
          </div>

          {noticeMsg && (
            <p className="pt-1 text-xs font-medium text-emerald-700 dark:text-emerald-300" data-testid="ops-notice">
              {noticeMsg}
            </p>
          )}
          {errorMsg && (
            <p className="pt-1 text-xs font-medium text-red-600 dark:text-red-400" data-testid="ops-error">
              {errorMsg}
            </p>
          )}
        </CardHeader>
      </Card>

      {/* Main Scrollable Viewport inside 100dvh Shell */}
      <div className="min-h-0 flex-1 overflow-y-auto pr-0.5" data-testid="ops-scroll-area">
        {tab === "queue" ? (
          queueLoading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-28 w-full" />
            </div>
          ) : !queueData || queueData.items.length === 0 ? (
            <Card>
              <CardContent className="p-6 text-center text-sm text-muted-foreground">
                {tOps("queue.empty")}
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-2.5 pb-1">
              {queueData.items.map((item) => {
                const isRouting = routingId === item.complaint_id;
                const badgeVariant = STAGE_BADGE_MAP[item.status] || "default";
                return (
                  <Card
                    key={item.complaint_id}
                    data-testid={`ops-queue-item-${item.ticket_id}`}
                  >
                    <CardContent className="space-y-2 p-3 sm:p-4">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className="font-mono text-[11px]">
                            {item.ticket_id}
                          </Badge>
                          <Badge variant={badgeVariant}>
                            {stageLabel(item.status)}
                          </Badge>
                          <Badge
                            variant={
                              item.priority_band === "critical" || item.priority_band === "high"
                                ? "danger"
                                : "secondary"
                            }
                          >
                            P{Math.round(item.priority_score)}
                          </Badge>
                        </div>
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                          <Clock className="h-3 w-3" />
                          {tOps("queue.slaDue", { value: formatShortSla(item.sla_due_at) })}
                        </span>
                      </div>

                      <div>
                        <p className="text-sm font-semibold leading-snug text-foreground">
                          {item.title}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                          <Badge variant="outline">{item.category_name}</Badge>
                          {item.department_name && (
                            <Badge variant="secondary">{item.department_name}</Badge>
                          )}
                          {item.ward_number && (
                            <Badge variant="outline">
                              #{item.ward_number} {item.ward_name || ""}
                            </Badge>
                          )}
                          {item.supporter_count > 0 && (
                            <span>{tOps("queue.supporters", { count: item.supporter_count })}</span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          {item.assigned_worker_name ? (
                            <>
                              <Badge variant="resolved" className="gap-1">
                                <UserCheck className="h-3 w-3" />
                                {tOps("queue.assignedTo", {
                                  name: item.assigned_worker_name,
                                  username: item.assigned_worker_username || "",
                                })}
                              </Badge>
                              {item.team_name && (
                                <Badge variant="secondary">
                                  {tOps("queue.teamBadge", { team: item.team_name })}
                                </Badge>
                              )}
                            </>
                          ) : (
                            <Badge variant="pending">{tOps("queue.unassignedChip")}</Badge>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="default"
                            disabled={isRouting}
                            onClick={() => void handleAutoAssign(item)}
                            data-testid={`ops-auto-btn-${item.ticket_id}`}
                            className="min-h-[36px] text-xs"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            {isRouting ? tOps("queue.autoAssigning") : tOps("queue.autoAssignBtn")}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setModalItem(item);
                              setDispatchNote("");
                            }}
                            data-testid={`ops-manual-btn-${item.ticket_id}`}
                            className="min-h-[36px] text-xs"
                          >
                            {item.assigned_worker_id
                              ? tOps("queue.reassignBtn")
                              : tOps("queue.manualAssignBtn")}
                          </Button>
                          <Link href={`/complaints/${item.complaint_id}`}>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="min-h-[36px] text-xs"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              {tOps("queue.openTicketBtn")}
                            </Button>
                          </Link>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )
        ) : tab === "teams" ? (
          <div className="grid grid-cols-1 gap-3 pb-1 lg:grid-cols-2">
            {/* City Field Teams */}
            <Card>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-1.5 text-sm">
                    <Users className="h-4 w-4 text-primary" />
                    {tOps("teams.teamsHeading")}
                  </CardTitle>
                  <Button
                    type="button"
                    size="sm"
                    variant={showCreateTeam ? "secondary" : "default"}
                    onClick={() => setShowCreateTeam((v) => !v)}
                    data-testid="ops-new-team-toggle"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {tOps("teams.createToggleBtn")}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {showCreateTeam && (
                  <form
                    onSubmit={(e) => void handleCreateTeam(e)}
                    className="space-y-2 rounded-xl border border-border bg-muted/40 p-3"
                    data-testid="ops-create-team-form"
                  >
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block font-medium">
                          {tOps("teams.codeLabel")}
                        </label>
                        <Input
                          value={teamCode}
                          onChange={(e) => setTeamCode(e.target.value)}
                          placeholder={tOps("teams.codePlaceholder")}
                          data-testid="ops-team-code-input"
                          required
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-medium">
                          {tOps("teams.deptLabel")}
                        </label>
                        <Input
                          value={teamDept}
                          onChange={(e) => setTeamDept(e.target.value)}
                          placeholder={tOps("teams.deptPlaceholder")}
                          data-testid="ops-team-dept-input"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">{tOps("teams.nameLabel")}</label>
                      <Input
                        value={teamName}
                        onChange={(e) => setTeamName(e.target.value)}
                        placeholder={tOps("teams.namePlaceholder")}
                        data-testid="ops-team-name-input"
                        required
                      />
                    </div>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={creatingTeam}
                      data-testid="ops-create-team-submit"
                    >
                      {creatingTeam ? tOps("teams.creatingBtn") : tOps("teams.createSubmitBtn")}
                    </Button>
                  </form>
                )}

                {teamsLoading ? (
                  <Skeleton className="h-24 w-full" />
                ) : (
                  teamsData.map((tm) => (
                    <div
                      key={tm.id}
                      className="space-y-2 rounded-xl border border-border p-3"
                      data-testid={`ops-team-card-${tm.code}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div>
                          <p className="font-semibold text-foreground">{tm.name}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">{tm.code}</p>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {tm.department_name && (
                            <Badge variant="secondary">{tm.department_name}</Badge>
                          )}
                          <Badge variant="outline">
                            {tOps("teams.membersCount", { count: tm.members.length })}
                          </Badge>
                        </div>
                      </div>

                      {tm.members.length === 0 ? (
                        <p className="text-muted-foreground">{tOps("teams.noMembers")}</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {tm.members.map((m) => (
                            <Badge
                              key={m.id}
                              variant={m.is_available ? "resolved" : "pending"}
                              className="gap-1"
                            >
                              <span>{m.full_name}</span>
                              <span className="opacity-75">
                                ({m.active_task_count})
                              </span>
                            </Badge>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <select
                          aria-label={tOps("teams.addMemberLabel")}
                          value={memberPick[tm.id] || ""}
                          onChange={(e) =>
                            setMemberPick((prev) => ({ ...prev, [tm.id]: e.target.value }))
                          }
                          className="h-9 min-w-0 flex-1 rounded-xl border border-border bg-background px-2 text-xs"
                        >
                          <option value="">{tOps("teams.addMemberLabel")}</option>
                          {rosterData.map((w) => (
                            <option key={w.user_id} value={w.user_id}>
                              {w.full_name} (@{w.username})
                            </option>
                          ))}
                        </select>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={!memberPick[tm.id] || addingMemberTeamId === tm.id}
                          onClick={() => void handleAddMember(tm.id, tm.name)}
                        >
                          {tOps("teams.addMemberBtn")}
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            {/* City Worker Roster */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-1.5 text-sm">
                  <UserCheck className="h-4 w-4 text-primary" />
                  {tOps("teams.rosterHeading")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {rosterLoading ? (
                  <Skeleton className="h-24 w-full" />
                ) : (
                  rosterData.map((w) => (
                    <div
                      key={w.user_id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3"
                      data-testid={`ops-roster-worker-${w.username}`}
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground">{w.full_name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          @{w.username}
                          {w.department_name ? ` · ${w.department_name}` : ""}
                          {w.ward_number ? ` · #${w.ward_number}` : ""}
                        </p>
                        {w.skills.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {w.skills.map((sk) => (
                              <Badge key={sk} variant="outline" className="text-[10px]">
                                {sk}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <Badge variant={w.is_available ? "resolved" : "pending"}>
                          {w.is_available ? tOps("modal.available") : tOps("modal.busy")}
                        </Badge>
                        <span className="text-[11px] text-muted-foreground">
                          {tOps("modal.loadCount", {
                            active: w.active_task_count,
                            max: w.max_active_tasks,
                          })}{" "}
                          · {tOps("teams.solvedCount", { count: w.solved_count })}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 pb-1 lg:grid-cols-2" data-testid="ops-sla-panel">
            {/* SLA Trajectory & Pause Controls */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-1.5 text-sm">
                  <Clock className="h-4 w-4 text-primary" />
                  {tOps("sla.riskSectionTitle")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                {slaLoading ? (
                  <Skeleton className="h-24 w-full" />
                ) : !slaData || slaData.items.length === 0 ? (
                  <p className="text-muted-foreground">{tOps("sla.noAtRisk")}</p>
                ) : (
                  slaData.items.map((it) => {
                    const isPaused = Boolean(it.sla_paused_at);
                    const busy = savingPauseId === it.complaint_id;
                    return (
                      <div
                        key={it.complaint_id}
                        className="space-y-2 rounded-xl border border-border p-3"
                        data-testid={`ops-sla-item-${it.ticket_id}`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="outline" className="font-mono text-[11px]">
                              {it.ticket_id}
                            </Badge>
                            <Badge
                              variant={
                                it.breach_risk === "breached" || it.breach_risk === "severe"
                                  ? "danger"
                                  : it.breach_risk === "at_risk" || it.breach_risk === "paused"
                                  ? "pending"
                                  : "resolved"
                              }
                            >
                              {tOps(`sla.riskLabels.${it.breach_risk}`)}
                            </Badge>
                            {it.escalation_level > 0 && (
                              <Badge variant="danger">
                                {tOps("sla.escalatedBadge", { level: it.escalation_level })}
                              </Badge>
                            )}
                          </div>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {tOps("sla.elapsedPct", { pct: Math.round(it.elapsed_pct) })}
                          </span>
                        </div>

                        <p className="font-semibold text-foreground">{it.title}</p>
                        {it.sla_pause_reason && (
                          <p className="rounded-lg bg-amber-500/10 px-2 py-1 text-[11px] text-amber-900 dark:text-amber-200">
                            {it.sla_pause_reason}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2">
                          <span className="text-[11px] text-muted-foreground">
                            {it.assigned_worker_name
                              ? `@${it.assigned_worker_username}`
                              : tOps("queue.unassignedChip")}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isPaused ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="default"
                                disabled={busy}
                                onClick={() => void handleResumeSla(it.complaint_id, it.ticket_id)}
                                data-testid={`ops-sla-resume-btn-${it.ticket_id}`}
                                className="h-8 text-xs"
                              >
                                <PlayCircle className="h-3.5 w-3.5" />
                                {tOps("sla.resumeBtn")}
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => {
                                  setPauseTargetId((prev) =>
                                    prev === it.complaint_id ? null : it.complaint_id
                                  );
                                  setPauseReasonInput("");
                                }}
                                data-testid={`ops-sla-pause-toggle-${it.ticket_id}`}
                                className="h-8 text-xs"
                              >
                                <PauseCircle className="h-3.5 w-3.5" />
                                {tOps("sla.pauseBtn")}
                              </Button>
                            )}
                            <Link href={`/complaints/${it.complaint_id}`}>
                              <Button type="button" size="sm" variant="ghost" className="h-8 text-xs">
                                <ExternalLink className="h-3.5 w-3.5" />
                                {tOps("queue.openTicketBtn")}
                              </Button>
                            </Link>
                          </div>
                        </div>

                        {pauseTargetId === it.complaint_id && !isPaused && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <Input
                              value={pauseReasonInput}
                              onChange={(e) => setPauseReasonInput(e.target.value)}
                              placeholder={tOps("sla.pauseReasonPlaceholder")}
                              data-testid={`ops-sla-pause-input-${it.ticket_id}`}
                              className="h-8 min-w-0 flex-1 text-xs"
                            />
                            <Button
                              type="button"
                              size="sm"
                              disabled={busy || pauseReasonInput.trim().length < 4}
                              onClick={() => void handlePauseSla(it.complaint_id, it.ticket_id)}
                              data-testid={`ops-sla-pause-confirm-${it.ticket_id}`}
                              className="h-8 text-xs"
                            >
                              {tOps("sla.pauseConfirmBtn")}
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>

            {/* Recent Escalation Ladder Events */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-1.5 text-sm">
                  <AlertTriangle className="h-4 w-4 text-civic-danger" />
                  {tOps("sla.escalationsTitle")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {slaLoading ? (
                  <Skeleton className="h-24 w-full" />
                ) : !slaData || slaData.recent_escalations.length === 0 ? (
                  <p className="text-muted-foreground">{tOps("sla.noEscalations")}</p>
                ) : (
                  slaData.recent_escalations.map((esc) => (
                    <div
                      key={esc.id}
                      className="space-y-1 rounded-xl border border-border p-3"
                      data-testid={`ops-escalation-${esc.ticket_id}-${esc.level}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className="font-mono text-[11px]">
                            {esc.ticket_id}
                          </Badge>
                          <Badge variant={esc.level >= 100 ? "danger" : "pending"}>
                            {tOps("sla.escalatedBadge", { level: esc.level })}
                          </Badge>
                          <Badge variant="secondary">{esc.target_role}</Badge>
                        </div>
                        {esc.escalated_to_username && (
                          <span className="text-[11px] text-muted-foreground">
                            @{esc.escalated_to_username}
                          </span>
                        )}
                      </div>
                      <p className="text-muted-foreground">{esc.reason}</p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      {/* Candidate Scorer Sheet */}
      <Sheet
        open={Boolean(modalItem)}
        onClose={() => setModalItem(null)}
        title={tOps("modal.title")}
        closeLabel={tActions("close")}
        className="sm:max-w-lg"
      >
        {modalItem && (
          <div className="space-y-3 text-xs" data-testid="ops-candidates-modal">
            <div className="rounded-xl border border-border bg-muted/40 p-2.5">
              <div className="flex items-center gap-1.5">
                <Badge variant="outline" className="font-mono">
                  {modalItem.ticket_id}
                </Badge>
                <Badge variant="secondary">{modalItem.category_name}</Badge>
              </div>
              <p className="mt-1 font-semibold text-foreground">{modalItem.title}</p>
              <p className="text-[11px] text-muted-foreground">{tOps("modal.subtitle")}</p>
            </div>

            <div>
              <label htmlFor="ops-dispatch-note" className="mb-1 block font-medium">
                {tOps("modal.noteLabel")}
              </label>
              <Input
                id="ops-dispatch-note"
                value={dispatchNote}
                onChange={(e) => setDispatchNote(e.target.value)}
                placeholder={tOps("modal.notePlaceholder")}
                data-testid="ops-dispatch-note-input"
              />
            </div>

            {candidatesLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : candidates.length === 0 ? (
              <p className="text-muted-foreground">{tOps("modal.noCandidates")}</p>
            ) : (
              <div className="space-y-2">
                {candidates.map((c) => {
                  const busy = assigningWorkerId === c.worker.user_id;
                  return (
                    <div
                      key={c.worker.user_id}
                      className="space-y-2 rounded-xl border border-border p-3"
                      data-testid={`ops-candidate-${c.worker.username}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-foreground">{c.worker.full_name}</p>
                          <p className="text-[11px] text-muted-foreground">
                            @{c.worker.username}
                            {c.team_name ? ` · ${c.team_name}` : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Badge variant={c.worker.is_available ? "resolved" : "pending"}>
                            {c.worker.is_available ? tOps("modal.available") : tOps("modal.busy")}
                          </Badge>
                          <Badge variant="default">
                            {tOps("modal.scoreLabel", { score: c.suitability_score })}
                          </Badge>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1 text-[11px]">
                        {c.department_match && (
                          <Badge variant="resolved">
                            <CheckCircle2 className="mr-0.5 h-3 w-3" />
                            {tOps("modal.deptMatch")}
                          </Badge>
                        )}
                        {c.ward_match && (
                          <Badge variant="resolved">{tOps("modal.wardMatch")}</Badge>
                        )}
                        {!c.ward_match && c.zone_match && (
                          <Badge variant="secondary">{tOps("modal.zoneMatch")}</Badge>
                        )}
                        {c.skill_match && (
                          <Badge variant="secondary">{tOps("modal.skillMatch")}</Badge>
                        )}
                        {typeof c.distance_km === "number" && (
                          <Badge variant="outline">
                            {tOps("modal.distanceKm", { km: c.distance_km })}
                          </Badge>
                        )}
                        <Badge variant="outline">
                          {tOps("modal.loadCount", {
                            active: c.worker.active_task_count,
                            max: c.worker.max_active_tasks,
                          })}
                        </Badge>
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        disabled={Boolean(assigningWorkerId)}
                        onClick={() => void handleManualAssign(c)}
                        data-testid={`ops-select-candidate-${c.worker.username}`}
                        className="w-full"
                      >
                        {busy ? tOps("modal.assigningBtn") : tOps("modal.selectBtn")}
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Sheet>
    </div>
  );
}
