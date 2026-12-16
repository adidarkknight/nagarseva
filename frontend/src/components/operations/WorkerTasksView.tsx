"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, ExternalLink, MapPin, Play, RefreshCw, Shield, Wrench } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/routing";
import {
  fetchWorkerTasks,
  updateComplaintStatus,
  updateWorkerAvailability,
  type ComplaintStage,
  type WorkerTaskItem,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { useShellStore } from "@/lib/store";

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

function formatSlaCountdown(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const diffHours = Math.round((d.getTime() - Date.now()) / 3600000);
  if (diffHours <= 0) return "0h";
  if (diffHours < 48) return `${diffHours}h`;
  return `${Math.round(diffHours / 24)}d`;
}

export function WorkerTasksView() {
  const locale = useLocale();
  const tW = useTranslations("worker");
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

  const isWorkerUser =
    Boolean(user) &&
    (user?.role === "worker" || user?.role === "admin" || user?.role === "super_admin");
  const effectiveCity = cityCode || user?.city_code || "IND";

  const [includeClosed, setIncludeClosed] = React.useState(false);
  const [togglingShift, setTogglingShift] = React.useState(false);
  const [startingId, setStartingId] = React.useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["worker-tasks", user?.id, includeClosed, effectiveCity, locale],
    queryFn: () => fetchWorkerTasks(includeClosed, effectiveCity, locale),
    enabled: Boolean(accessToken) && isWorkerUser,
  });

  const handleToggleAvailability = async () => {
    if (!data) return;
    setErrorMsg(null);
    setNoticeMsg(null);
    setTogglingShift(true);
    try {
      await updateWorkerAvailability(
        { is_available: !data.is_available },
        effectiveCity,
        locale
      );
      setNoticeMsg(tW("availabilitySaved"));
      await refetch();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to update availability");
    } finally {
      setTogglingShift(false);
    }
  };

  const handleStartWork = async (task: WorkerTaskItem) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    setStartingId(task.complaint_id);
    try {
      await updateComplaintStatus(
        task.complaint_id,
        { status: "in_progress" },
        effectiveCity,
        locale
      );
      setNoticeMsg(tW("startedSuccess", { ticketId: task.ticket_id }));
      await refetch();
      await queryClient.invalidateQueries({ queryKey: ["complaints-feed"] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to start work");
    } finally {
      setStartingId(null);
    }
  };

  if (!isWorkerUser) {
    return (
      <div className="flex h-full items-center justify-center overflow-hidden p-2">
        <Card className="w-full max-w-md" data-testid="worker-auth-required">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Shield className="h-5 w-5 text-primary" />
              {tW("signInTitle")}
            </CardTitle>
            <CardDescription>{tW("signInDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/auth" className="block">
              <Button className="min-h-[44px] w-full">{tW("signInBtn")}</Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden" data-testid="worker-dashboard">
      <Card className="shrink-0">
        <CardHeader className="pb-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                <Wrench className="h-4 w-4 shrink-0 text-primary" />
                <span className="truncate">{tW("title")}</span>
              </CardTitle>
              <CardDescription className="truncate text-xs">{tW("subtitle")}</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={data?.is_available ? "default" : "outline"}
                disabled={togglingShift || !data}
                onClick={() => void handleToggleAvailability()}
                data-testid="worker-availability-toggle"
              >
                {data?.is_available ? tW("toggleBtnAvailable") : tW("toggleBtnBusy")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void refetch()}
                aria-label="refresh"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant={data?.is_available ? "resolved" : "pending"} data-testid="worker-shift-badge">
                {data?.is_available ? tW("available") : tW("busy")}
              </Badge>
              {data && (
                <>
                  <Badge variant="secondary" data-testid="worker-open-count">
                    {tW("openCount", { count: data.active_count })}
                  </Badge>
                  <Badge variant="outline">
                    {tW("resolvedCount", { count: data.resolved_count })}
                  </Badge>
                </>
              )}
            </div>

            <Button
              type="button"
              size="sm"
              variant={includeClosed ? "default" : "outline"}
              onClick={() => setIncludeClosed((v) => !v)}
              className="h-8 text-xs"
            >
              {tW("showClosed")}
            </Button>
          </div>

          {noticeMsg && (
            <p className="pt-1 text-xs font-medium text-emerald-700 dark:text-emerald-300" data-testid="worker-notice">
              {noticeMsg}
            </p>
          )}
          {errorMsg && (
            <p className="pt-1 text-xs font-medium text-red-600 dark:text-red-400">
              {errorMsg}
            </p>
          )}
        </CardHeader>
      </Card>

      {/* Scrollable Tasks List inside 100dvh Shell */}
      <div className="min-h-0 flex-1 overflow-y-auto pr-0.5" data-testid="worker-tasks-scroll">
        {isLoading ? (
          <div className="space-y-2.5">
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
        ) : !data || data.tasks.length === 0 ? (
          <Card>
            <CardContent className="p-6 text-center text-sm text-muted-foreground">
              {tW("empty")}
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2.5 pb-1">
            {data.tasks.map((task) => {
              const canStart =
                task.status === "submitted" ||
                task.status === "verified" ||
                task.status === "assigned";
              const isStarting = startingId === task.complaint_id;
              return (
                <Card key={task.complaint_id} data-testid={`worker-task-${task.ticket_id}`}>
                  <CardContent className="space-y-2 p-3 sm:p-4">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="font-mono text-[11px]">
                          {task.ticket_id}
                        </Badge>
                        <Badge variant={STAGE_BADGE_MAP[task.status] || "default"}>
                          {stageLabel(task.status)}
                        </Badge>
                        <Badge
                          variant={
                            task.priority_band === "critical" || task.priority_band === "high"
                              ? "danger"
                              : "secondary"
                          }
                        >
                          P{Math.round(task.priority_score)}
                        </Badge>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                        <Clock className="h-3 w-3" />
                        {tW("slaLabel", { value: formatSlaCountdown(task.sla_due_at) })}
                      </span>
                    </div>

                    <div>
                      <p className="text-sm font-semibold text-foreground">{task.title}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        <Badge variant="outline">{task.category_name}</Badge>
                        {task.ward_number && (
                          <Badge variant="outline">
                            <MapPin className="mr-0.5 h-3 w-3" />
                            #{task.ward_number} {task.ward_name || ""}
                          </Badge>
                        )}
                        {task.team_name && <Badge variant="secondary">{task.team_name}</Badge>}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {task.address_text || tW("addressMissing")}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/60 pt-2">
                      {canStart && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={isStarting}
                          onClick={() => void handleStartWork(task)}
                          data-testid={`worker-start-btn-${task.ticket_id}`}
                          className="min-h-[38px]"
                        >
                          <Play className="h-3.5 w-3.5" />
                          {isStarting ? tW("startingBtn") : tW("startWorkBtn")}
                        </Button>
                      )}
                      <Link href={`/complaints/${task.complaint_id}`}>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          data-testid={`worker-open-btn-${task.ticket_id}`}
                          className="min-h-[38px]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          {tW("openTicketBtn")}
                        </Button>
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
