"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock,
  Flame,
  GitMerge,
  Lock,
  MapPin,
  MessageSquarePlus,
  PauseCircle,
  PhoneCall,
  PlayCircle,
  Radio,
  RotateCcw,
  Send,
  Shield,
  Star,
  ThumbsUp,
  UserCheck,
  Wrench,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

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
  ApiError,
  type ComplaintDetailResponse,
  type ComplaintStage,
  addComplaintNote,
  fetchComplaintDetail,
  getTicketWebSocketUrl,
  pauseComplaintSla,
  resumeComplaintSla,
  submitComplaintRating,
  supportComplaint,
  trackComplaintByTicket,
  unsupportComplaint,
  updateComplaintStatus,
  verifyComplaintClosure,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { useShellStore } from "@/lib/store";

const PRIMARY_STAGES: ComplaintStage[] = [
  "submitted",
  "verified",
  "assigned",
  "in_progress",
  "proof_uploaded",
  "citizen_verification",
  "resolved",
];

const ALL_STAFF_STAGES: ComplaintStage[] = [
  "submitted",
  "verified",
  "assigned",
  "in_progress",
  "proof_uploaded",
  "citizen_verification",
  "resolved",
  "reopened",
  "escalated",
];

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function bandVariant(band: string): "danger" | "pending" | "default" | "outline" {
  if (band === "critical") return "danger";
  if (band === "high") return "pending";
  if (band === "medium") return "default";
  return "outline";
}

function statusVariant(st: string): "resolved" | "danger" | "pending" | "secondary" | "outline" {
  if (st === "resolved" || st === "closed") return "resolved";
  if (st === "escalated" || st === "reopened") return "danger";
  if (st === "in_progress" || st === "assigned" || st === "proof_uploaded") return "pending";
  return "secondary";
}

export function ComplaintDetailView({ idOrTicket }: { idOrTicket: string }) {
  const locale = useLocale();
  const t = useTranslations("detail");
  const tFeed = useTranslations("feed");
  const { cityCode } = useShellStore();
  const user = useAuthStore((s) => s.user);

  const [detail, setDetail] = React.useState<ComplaintDetailResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = React.useState<string | null>(null);
  const [supporting, setSupporting] = React.useState(false);

  // WebSocket connection state
  const [wsState, setWsState] = React.useState<"connecting" | "live" | "polling">("connecting");

  // Live SLA clock
  const [nowMs, setNowMs] = React.useState<number>(() => Date.now());
  React.useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Staff controls state
  const [nextStage, setNextStage] = React.useState<ComplaintStage>("verified");
  const [delayInput, setDelayInput] = React.useState("");
  const [stageNoteInput, setStageNoteInput] = React.useState("");
  const [savingStatus, setSavingStatus] = React.useState(false);

  const [noteInput, setNoteInput] = React.useState("");
  const [noteInternal, setNoteInternal] = React.useState(true);
  const [savingNote, setSavingNote] = React.useState(false);
  const [pauseReason, setPauseReason] = React.useState("");
  const [savingSlaPause, setSavingSlaPause] = React.useState(false);

  // T-020 Citizen verification & rating state
  const [verifying, setVerifying] = React.useState(false);
  const [showReopenBox, setShowReopenBox] = React.useState(false);
  const [reopenReason, setReopenReason] = React.useState("");
  const [ratingStars, setRatingStars] = React.useState(5);
  const [ratingTags, setRatingTags] = React.useState<string[]>([]);
  const [ratingComment, setRatingComment] = React.useState("");
  const [submittingRating, setSubmittingRating] = React.useState(false);

  const isStaff =
    user?.role === "admin" || user?.role === "super_admin" || user?.role === "dept_officer";
  const isWorker = user?.role === "worker";
  const authUserId = user?.id ?? null;
  const authHydrated = useAuthStore((s) => s.hydrated);
  const loadSeqRef = React.useRef(0);

  const loadDetail = React.useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setErrorMsg(null);
    try {
      const data = UUID_RE.test(idOrTicket)
        ? await fetchComplaintDetail(idOrTicket, cityCode, locale)
        : await trackComplaintByTicket(idOrTicket, cityCode, locale);
      if (seq !== loadSeqRef.current) return;
      setDetail(data);
      setNextStage((data.status as ComplaintStage) || "submitted");
      setDelayInput(data.delay_reason ?? "");
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      setErrorMsg(err instanceof ApiError ? err.detail : t("notFound"));
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, [idOrTicket, cityCode, locale, t]);

  React.useEffect(() => {
    if (!authHydrated) return;
    void authUserId;
    if (!detail) {
      setLoading(true);
    }
    void loadDetail();
    // Re-fetch seamlessly once auth is hydrated without resetting UI skeleton.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadDetail, authUserId, authHydrated]);

  const loadDetailRef = React.useRef(loadDetail);
  React.useEffect(() => {
    loadDetailRef.current = loadDetail;
  }, [loadDetail]);

  // Real-time WebSocket subscription on canonical complaint UUID
  const canonicalId = detail?.id ?? null;
  React.useEffect(() => {
    if (!canonicalId || typeof WebSocket === "undefined") {
      setWsState("polling");
      return;
    }
    let closed = false;
    let ws: WebSocket | null = null;
    let pingTimer: number | null = null;

    try {
      setWsState("connecting");
      ws = new WebSocket(getTicketWebSocketUrl(canonicalId));
      ws.onopen = () => {
        if (closed) return;
        setWsState("live");
        pingTimer = window.setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send("ping");
          }
        }, 25000);
      };
      ws.onmessage = (evt) => {
        if (closed) return;
        try {
          const msg = JSON.parse(String(evt.data)) as {
            event?: string;
            status?: string;
            priority_score?: number;
            priority_band?: string;
            supporter_count?: number;
            delay_reason?: string | null;
          };
          if (
            msg.event === "status_updated" ||
            msg.event === "support_updated" ||
            msg.event === "note_added" ||
            msg.event === "complaint_merged"
          ) {
            setDetail((prev) =>
              prev
                ? {
                    ...prev,
                    status: msg.status ?? prev.status,
                    priority_score: msg.priority_score ?? prev.priority_score,
                    priority_band: msg.priority_band ?? prev.priority_band,
                    supporter_count: msg.supporter_count ?? prev.supporter_count,
                    delay_reason:
                      msg.delay_reason !== undefined ? msg.delay_reason : prev.delay_reason,
                  }
                : prev
            );
            void loadDetailRef.current();
          }
        } catch {
          // Ignore malformed WS frame.
        }
      };
      ws.onerror = () => {
        if (!closed) setWsState("polling");
      };
      ws.onclose = () => {
        if (!closed) setWsState("polling");
      };
    } catch {
      setWsState("polling");
    }

    return () => {
      closed = true;
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close();
      }
    };
  }, [canonicalId]);

  const stageLabel = (st: string): string => {
    const map: Record<string, string> = {
      submitted: t("stageSubmitted"),
      verified: t("stageVerified"),
      assigned: t("stageAssigned"),
      in_progress: t("stageInProgress"),
      proof_uploaded: t("stageProofUploaded"),
      citizen_verification: t("stageCitizenVerification"),
      resolved: t("stageResolved"),
      reopened: t("stageReopened"),
      escalated: t("stageEscalated"),
      merged: t("stageMerged"),
    };
    return map[st] ?? st;
  };

  const bandLabel = (band: string) => {
    if (band === "critical") return tFeed("bandCritical");
    if (band === "high") return tFeed("bandHigh");
    if (band === "medium") return tFeed("bandMedium");
    return tFeed("bandLow");
  };

  const handleToggleSupport = async () => {
    if (!detail) return;
    if (!user) {
      setNoticeMsg(tFeed("signInToSupport"));
      return;
    }
    setSupporting(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = detail.viewer_has_supported
        ? await unsupportComplaint(detail.id, cityCode, locale)
        : await supportComplaint(detail.id, cityCode, locale);
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              viewer_has_supported: res.supported,
              supporter_count: res.supporter_count,
              priority_score: res.priority_score,
              priority_band: res.priority_band,
            }
          : prev
      );
      const pts = res.points_awarded > 0 ? ` (+${res.points_awarded} ${tFeed("ptsShort")})` : "";
      setNoticeMsg(`${res.message}${pts}`);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : t("updateFailed"));
    } finally {
      setSupporting(false);
    }
  };

  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSavingStatus(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const updated = await updateComplaintStatus(
        detail.id,
        {
          status: nextStage,
          delay_reason: delayInput.trim() || null,
          note: stageNoteInput.trim() || null,
        },
        cityCode,
        locale
      );
      setDetail(updated);
      setStageNoteInput("");
      setNoticeMsg(t("statusSavedNotice", { status: stageLabel(updated.status) }));
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : t("updateFailed"));
    } finally {
      setSavingStatus(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || noteInput.trim().length < 2) return;
    setSavingNote(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await addComplaintNote(
        detail.id,
        { note: noteInput.trim(), is_internal: noteInternal },
        cityCode,
        locale
      );
      setNoteInput("");
      setNoticeMsg(noteInternal ? t("internalNoteSaved") : t("publicNoteSaved"));
      await loadDetail();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : t("updateFailed"));
    } finally {
      setSavingNote(false);
    }
  };

  const handlePauseSla = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || pauseReason.trim().length < 4) return;
    setSavingSlaPause(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await pauseComplaintSla(detail.id, pauseReason.trim(), cityCode, locale);
      setPauseReason("");
      setNoticeMsg(t("slaPausedNotice"));
      await loadDetail();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : t("updateFailed"));
    } finally {
      setSavingSlaPause(false);
    }
  };

  const handleResumeSla = async () => {
    if (!detail) return;
    setSavingSlaPause(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await resumeComplaintSla(detail.id, undefined, cityCode, locale);
      setNoticeMsg(t("slaResumedNotice"));
      await loadDetail();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : t("updateFailed"));
    } finally {
      setSavingSlaPause(false);
    }
  };

  const canCitizenVerifyOrRate = Boolean(
    user &&
      detail &&
      ((detail.reporter_username && user.username === detail.reporter_username) ||
        detail.viewer_has_supported)
  );
  const viewerAlreadyRated = Boolean(
    user && detail?.ratings?.some((r) => r.citizen_username === user.username)
  );

  const handleConfirmFixed = async () => {
    if (!detail) return;
    setVerifying(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await verifyComplaintClosure(
        detail.id,
        { decision: "confirmed" },
        cityCode,
        locale
      );
      setShowReopenBox(false);
      setNoticeMsg(t("verify.confirmedNotice", { points: res.points_awarded }));
      await loadDetail();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : t("updateFailed"));
    } finally {
      setVerifying(false);
    }
  };

  const handleReopenComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || reopenReason.trim().length < 4) return;
    setVerifying(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await verifyComplaintClosure(
        detail.id,
        { decision: "reopened", reason: reopenReason.trim() },
        cityCode,
        locale
      );
      setShowReopenBox(false);
      setReopenReason("");
      setNoticeMsg(t("verify.reopenedNotice", { hours: res.sla_hours }));
      await loadDetail();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : t("updateFailed"));
    } finally {
      setVerifying(false);
    }
  };

  const toggleRatingTag = (tag: string) => {
    setRatingTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const handleSubmitRating = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSubmittingRating(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await submitComplaintRating(
        detail.id,
        {
          stars: ratingStars,
          tags: ratingTags,
          comment: ratingComment.trim() || null,
        },
        cityCode,
        locale
      );
      setRatingComment("");
      setNoticeMsg(t("rating.savedNotice"));
      await loadDetail();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : t("updateFailed"));
    } finally {
      setSubmittingRating(false);
    }
  };

  const dateFmt = React.useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
    [locale]
  );

  // Format SLA countdown cleanly
  const slaDisplay = React.useMemo(() => {
    if (!detail?.sla_due_at) return { label: t("slaPending"), overdue: false };
    if (detail.status === "resolved" || detail.status === "closed") {
      return { label: t("slaCompleted"), overdue: false };
    }
    const diffSec = Math.floor((new Date(detail.sla_due_at).getTime() - nowMs) / 1000);
    const absSec = Math.abs(diffSec);
    const hours = Math.floor(absSec / 3600);
    const mins = Math.floor((absSec % 3600) / 60);
    const secs = absSec % 60;
    if (diffSec >= 0) {
      return {
        label: t("slaRemaining", { hours, mins, secs }),
        overdue: false,
      };
    }
    return {
      label: t("slaOverdue", { hours, mins }),
      overdue: true,
    };
  }, [detail?.sla_due_at, detail?.status, nowMs, t]);

  if (loading) {
    return (
      <div className="space-y-3" data-testid="detail-loading">
        <div className="h-14 animate-pulse rounded-2xl border border-border bg-muted/50" />
        <div className="h-44 animate-pulse rounded-2xl border border-border bg-muted/50" />
      </div>
    );
  }

  if (!detail) {
    return (
      <Card className="mx-auto max-w-md" data-testid="detail-not-found">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">{t("notFound")}</CardTitle>
          <CardDescription className="text-xs">{errorMsg || t("notFoundHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/complaints">
            <Button size="sm" variant="outline">
              <ArrowLeft className="h-3.5 w-3.5" />
              {t("backToFeed")}
            </Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  const activeStageIdx = PRIMARY_STAGES.indexOf(detail.status as ComplaintStage);
  const workerStageOptions: ComplaintStage[] = isWorker
    ? ["in_progress", "proof_uploaded"]
    : ALL_STAFF_STAGES;

  return (
    <div className="flex h-full flex-col gap-2.5 overflow-hidden" data-testid="complaint-detail-root">
      {/* Compact Header Strip */}
      <Card className="shrink-0">
        <CardHeader className="py-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Link href="/complaints" data-testid="detail-back-link">
                <Button size="sm" variant="outline" className="h-8 px-2">
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{t("backToFeed")}</span>
                </Button>
              </Link>
              <span
                className="truncate font-mono text-xs font-bold text-foreground sm:text-sm"
                data-testid="detail-ticket-id"
              >
                {detail.ticket_id}
              </span>
              <Badge
                variant={wsState === "live" ? "resolved" : "outline"}
                data-testid="detail-ws-status"
                className="shrink-0 gap-1 text-[10px]"
              >
                <Radio className={`h-3 w-3 ${wsState === "live" ? "animate-pulse" : ""}`} />
                {wsState === "live" ? t("wsLive") : t("wsPolling")}
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant={bandVariant(detail.priority_band)} data-testid="detail-priority-badge">
                <Flame className="h-3 w-3" />
                {bandLabel(detail.priority_band)} · {Math.round(detail.priority_score)}
              </Badge>
              <Badge variant={statusVariant(detail.status)} data-testid="detail-status-badge">
                {stageLabel(detail.status)}
              </Badge>
              {detail.sla_paused_at && (
                <Badge variant="pending" data-testid="detail-sla-paused-badge">
                  <PauseCircle className="mr-0.5 h-3 w-3" />
                  {t("slaPausedBadge")}
                </Badge>
              )}
              {(detail.escalation_level ?? 0) > 0 && (
                <Badge variant="danger" data-testid="detail-escalation-badge">
                  {t("escalationBadge", { level: detail.escalation_level ?? 0 })}
                </Badge>
              )}
              {detail.unconfirmed_closure && (
                <Badge variant="pending" data-testid="detail-unconfirmed-badge">
                  {t("unconfirmedBadge")}
                </Badge>
              )}
              <Button
                type="button"
                size="sm"
                variant={detail.viewer_has_supported ? "default" : "outline"}
                disabled={supporting}
                onClick={() => void handleToggleSupport()}
                data-testid="detail-support-btn"
                className="h-7 gap-1 px-2 text-xs"
              >
                <ThumbsUp className="h-3 w-3" />
                <span>{detail.viewer_has_supported ? tFeed("supportedBtn") : tFeed("supportPlusOne")}</span>
                <span>·</span>
                <span data-testid="detail-support-count">{detail.supporter_count}</span>
              </Button>
            </div>
          </div>
          {noticeMsg && (
            <p className="pt-1 text-[11px] font-medium text-primary" data-testid="detail-notice">
              {noticeMsg}
            </p>
          )}
          {errorMsg && (
            <p className="pt-1 text-[11px] font-medium text-red-600 dark:text-red-400">
              {errorMsg}
            </p>
          )}
        </CardHeader>
      </Card>

      {/* Scrollable Body inside 100dvh Shell */}
      <div className="min-h-0 flex-1 overflow-y-auto pr-0.5" data-testid="detail-scroll-area">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {/* Primary Column (2 cols on desktop) */}
          <div className="space-y-3 lg:col-span-2">
            {detail.master_ticket_id && detail.master_complaint_id && (
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs"
                data-testid="detail-merged-banner"
              >
                <span className="flex items-center gap-1.5 font-medium">
                  <GitMerge className="h-4 w-4 text-amber-700 dark:text-amber-300" />
                  {tFeed("mergedIntoBadge", { ticketId: detail.master_ticket_id })}
                </span>
                <Link
                  href={`/complaints/${detail.master_complaint_id}`}
                  className="font-semibold text-primary underline"
                >
                  {t("openMasterBtn")}
                </Link>
              </div>
            )}

            {(detail.status === "citizen_verification" || detail.status === "proof_uploaded") &&
              canCitizenVerifyOrRate && (
                <Card
                  className="border-primary/40 bg-primary/5"
                  data-testid="detail-verification-card"
                >
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-1.5 text-sm">
                      <CheckCircle2 className="h-4 w-4 text-primary" />
                      {t("verify.title")}
                    </CardTitle>
                    <CardDescription className="text-xs">{t("verify.subtitle")}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2.5 text-xs">
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={verifying}
                        onClick={() => void handleConfirmFixed()}
                        data-testid="verify-confirm-btn"
                        className="min-h-[38px]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {verifying && !showReopenBox
                          ? t("verify.confirmingBtn")
                          : t("verify.confirmBtn")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={showReopenBox ? "secondary" : "outline"}
                        disabled={verifying}
                        onClick={() => setShowReopenBox((v) => !v)}
                        data-testid="verify-reopen-toggle-btn"
                        className="min-h-[38px]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {t("verify.reopenToggleBtn")}
                      </Button>
                    </div>
                    {showReopenBox && (
                      <form
                        onSubmit={(e) => void handleReopenComplaint(e)}
                        className="space-y-2 border-t border-border/60 pt-2"
                      >
                        <Input
                          value={reopenReason}
                          onChange={(e) => setReopenReason(e.target.value)}
                          placeholder={t("verify.reopenPlaceholder")}
                          data-testid="verify-reopen-reason-input"
                          className="h-9 text-xs"
                        />
                        <Button
                          type="submit"
                          size="sm"
                          variant="destructive"
                          disabled={verifying || reopenReason.trim().length < 4}
                          data-testid="verify-reopen-submit-btn"
                        >
                          {verifying ? t("verify.reopeningBtn") : t("verify.reopenSubmitBtn")}
                        </Button>
                      </form>
                    )}
                  </CardContent>
                </Card>
              )}

            {detail.status === "resolved" && canCitizenVerifyOrRate && !viewerAlreadyRated && (
              <Card data-testid="detail-rating-card">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-1.5 text-sm">
                    <Star className="h-4 w-4 text-amber-500" />
                    {t("rating.title")}
                  </CardTitle>
                  <CardDescription className="text-xs">{t("rating.subtitle")}</CardDescription>
                </CardHeader>
                <CardContent className="text-xs">
                  <form onSubmit={(e) => void handleSubmitRating(e)} className="space-y-2.5">
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRatingStars(star)}
                          data-testid={`rating-star-${star}`}
                          aria-label={`${star} stars`}
                          className="rounded-lg p-1.5 transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Star
                            className={
                              star <= ratingStars
                                ? "h-5 w-5 fill-amber-400 text-amber-500"
                                : "h-5 w-5 text-muted-foreground"
                            }
                          />
                        </button>
                      ))}
                    </div>

                    <div className="space-y-1">
                      <p className="font-medium text-muted-foreground">{t("rating.tagsLabel")}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            ["Quick", t("rating.tags.quick")],
                            ["Polite", t("rating.tags.polite")],
                            ["Clean work", t("rating.tags.cleanWork")],
                            ["Needs improvement", t("rating.tags.needsImprovement")],
                          ] as const
                        ).map(([tagVal, tagLabel]) => {
                          const selected = ratingTags.includes(tagVal);
                          return (
                            <Button
                              key={tagVal}
                              type="button"
                              size="sm"
                              variant={selected ? "default" : "outline"}
                              onClick={() => toggleRatingTag(tagVal)}
                              data-testid={`rating-tag-${tagVal}`}
                              className="h-7 text-[11px]"
                            >
                              {tagLabel}
                            </Button>
                          );
                        })}
                      </div>
                    </div>

                    <Input
                      value={ratingComment}
                      onChange={(e) => setRatingComment(e.target.value)}
                      placeholder={t("rating.commentPlaceholder")}
                      data-testid="rating-comment-input"
                      className="h-9 text-xs"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={submittingRating}
                      data-testid="rating-submit-btn"
                    >
                      {submittingRating ? t("rating.submittingBtn") : t("rating.submitBtn")}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            )}

            {detail.ratings && detail.ratings.length > 0 && (
              <Card data-testid="detail-ratings-list">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-1.5 text-sm">
                    <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
                    {t("rating.recordedTitle")}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {detail.ratings.map((rt) => (
                    <div key={rt.id} className="space-y-1 rounded-xl border border-border p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <Badge variant="resolved">{rt.stars} / 5 ★</Badge>
                        {rt.citizen_username && (
                          <span className="text-[11px] text-muted-foreground">
                            @{rt.citizen_username}
                          </span>
                        )}
                      </div>
                      {rt.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {rt.tags.map((tg) => {
                            const tagText =
                              tg === "Quick"
                                ? t("rating.tags.quick")
                                : tg === "Polite"
                                ? t("rating.tags.polite")
                                : tg === "Clean work"
                                ? t("rating.tags.cleanWork")
                                : tg === "Needs improvement"
                                ? t("rating.tags.needsImprovement")
                                : tg;
                            return (
                              <Badge key={tg} variant="secondary" className="text-[10px]">
                                {tagText}
                              </Badge>
                            );
                          })}
                        </div>
                      )}
                      {rt.comment && <p className="text-foreground/90">{rt.comment}</p>}
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {/* Lifecycle Timeline Stepper */}
            <Card data-testid="detail-timeline-stepper">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">{t("timelineTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  {PRIMARY_STAGES.map((st, idx) => {
                    const completed = activeStageIdx >= 0 && idx < activeStageIdx;
                    const current = detail.status === st;
                    return (
                      <div
                        key={st}
                        className={
                          current
                            ? "inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 font-semibold text-primary-foreground"
                            : completed
                            ? "inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 font-medium text-emerald-800 dark:text-emerald-200"
                            : "inline-flex items-center gap-1 rounded-full border border-border bg-muted/30 px-2.5 py-1 text-muted-foreground"
                        }
                      >
                        {completed && <CheckCircle2 className="h-3 w-3 shrink-0" />}
                        <span>{stageLabel(st)}</span>
                      </div>
                    );
                  })}
                  {(detail.status === "reopened" || detail.status === "escalated") && (
                    <Badge variant="danger">{stageLabel(detail.status)}</Badge>
                  )}
                </div>
                {detail.escalations && detail.escalations.length > 0 && (
                  <div className="space-y-1.5 border-t border-border/60 pt-2" data-testid="detail-escalations-list">
                    <p className="text-[11px] font-semibold text-foreground">
                      {t("escalationsTitle")}
                    </p>
                    {detail.escalations.map((esc) => (
                      <div
                        key={esc.id}
                        className="rounded-lg border border-border/70 bg-muted/30 p-2 text-[11px]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <Badge variant={esc.level >= 100 ? "danger" : "pending"}>
                            {esc.level}% · {esc.target_role}
                          </Badge>
                          {esc.escalated_to_username && (
                            <span className="text-muted-foreground">
                              @{esc.escalated_to_username}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-muted-foreground">{esc.reason}</p>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Main Complaint Details + Media */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{detail.title}</CardTitle>
                <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                  <Badge variant="outline">{detail.category_name}</Badge>
                  {detail.subcategory_name && (
                    <Badge variant="secondary">{detail.subcategory_name}</Badge>
                  )}
                  {detail.ward_number && (
                    <Badge variant="outline">
                      <MapPin className="mr-0.5 h-3 w-3" />
                      {tFeed("wardBadge", { num: detail.ward_number })}
                    </Badge>
                  )}
                  {detail.severity_flag && (
                    <Badge variant="danger">{t("urgentTag")}</Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <p className="whitespace-pre-wrap leading-relaxed text-foreground/90">
                  {detail.description}
                </p>

                {detail.address_text && (
                  <p className="text-[11px] text-muted-foreground">
                    <MapPin className="mr-1 inline h-3 w-3" />
                    {detail.address_text}
                  </p>
                )}

                {detail.media.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {detail.media
                        .filter((m) => m.media_type === "image" && (m.public_url || m.signed_url))
                        .map((img) => (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            key={img.id}
                            src={img.public_url || img.signed_url || ""}
                            alt={detail.title}
                            className="h-28 w-full rounded-xl border border-border object-cover"
                          />
                        ))}
                    </div>
                    {detail.media
                      .filter(
                        (m) =>
                          (m.media_type === "voice" || m.media_type === "audio") && m.signed_url
                      )
                      .map((aud) => (
                        <audio key={aud.id} controls className="w-full" src={aud.signed_url || ""} />
                      ))}
                  </div>
                )}

                {detail.proofs && detail.proofs.length > 0 && (
                  <div
                    className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3"
                    data-testid="detail-proofs-card"
                  >
                    <p className="flex items-center gap-1.5 font-semibold text-foreground">
                      <Camera className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      {t("proofsTitle")}
                    </p>
                    <div className="space-y-2">
                      {detail.proofs.map((pr) => (
                        <div
                          key={pr.id}
                          className="space-y-1.5 rounded-lg border border-border bg-card p-2"
                        >
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <Badge variant="resolved">
                              {t("proofDistance", { meters: Math.round(pr.distance_meters) })}
                            </Badge>
                            <Badge variant="outline">{t("proofCameraTag")}</Badge>
                            {pr.worker_username && (
                              <span className="text-muted-foreground">@{pr.worker_username}</span>
                            )}
                          </div>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={pr.photo_url}
                            alt={detail.title}
                            className="max-h-48 w-full rounded-lg border border-border object-cover"
                          />
                          {pr.notes && <p className="text-xs text-foreground">{pr.notes}</p>}
                          {pr.vision_advisory_note && (
                            <p className="text-[11px] text-muted-foreground">
                              {t("proofAdvisory", { note: pr.vision_advisory_note })}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-[11px] text-muted-foreground">
                  <span data-testid="detail-reporter-name" className="inline-flex items-center gap-1">
                    <UserCheck className="h-3 w-3" />
                    {detail.reporter_username ? (
                      <>
                        @{detail.reporter_username}
                        {detail.is_anonymous && (
                          <Badge variant="outline" className="ml-1 text-[10px]">
                            {t("anonStaffVisible")}
                          </Badge>
                        )}
                      </>
                    ) : (
                      tFeed("anonymousAuthor")
                    )}
                  </span>
                  <span>{dateFmt.format(new Date(detail.created_at))}</span>
                </div>
                {detail.escalations && detail.escalations.length > 0 && (
                  <div className="space-y-1.5 border-t border-border/60 pt-2" data-testid="detail-escalations-list">
                    <p className="text-[11px] font-semibold text-foreground">
                      {t("escalationsTitle")}
                    </p>
                    {detail.escalations.map((esc) => (
                      <div
                        key={esc.id}
                        className="rounded-lg border border-border/70 bg-muted/30 p-2 text-[11px]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <Badge variant={esc.level >= 100 ? "danger" : "pending"}>
                            {esc.level}% · {esc.target_role}
                          </Badge>
                          {esc.escalated_to_username && (
                            <span className="text-muted-foreground">
                              @{esc.escalated_to_username}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-muted-foreground">{esc.reason}</p>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Chronological Timeline Log */}
            <Card data-testid="detail-events-list">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">{t("activityLogTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {detail.events.map((ev) => (
                  <div
                    key={ev.id}
                    data-testid={`detail-event-${ev.stage}`}
                    className={
                      ev.is_internal
                        ? "rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5"
                        : "rounded-xl border border-border bg-muted/20 p-2.5"
                    }
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={statusVariant(ev.stage)}>{stageLabel(ev.stage)}</Badge>
                        {ev.is_internal && (
                          <Badge variant="pending" data-testid="detail-internal-badge">
                            <Lock className="mr-0.5 h-3 w-3" />
                            {t("internalBadge")}
                          </Badge>
                        )}
                        {ev.actor_username && (
                          <span className="text-[11px] font-medium text-muted-foreground">
                            @{ev.actor_username}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-muted-foreground">
                        {dateFmt.format(new Date(ev.created_at))}
                      </span>
                    </div>
                    <p className="font-medium text-foreground">
                      {ev.localized_message || ev.message_key}
                    </p>
                    {typeof ev.details?.note === "string" && ev.details.note.trim() && (
                      <p className="mt-1 text-muted-foreground">{ev.details.note}</p>
                    )}
                  </div>
                ))}
                {detail.escalations && detail.escalations.length > 0 && (
                  <div className="space-y-1.5 border-t border-border/60 pt-2" data-testid="detail-escalations-list">
                    <p className="text-[11px] font-semibold text-foreground">
                      {t("escalationsTitle")}
                    </p>
                    {detail.escalations.map((esc) => (
                      <div
                        key={esc.id}
                        className="rounded-lg border border-border/70 bg-muted/30 p-2 text-[11px]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <Badge variant={esc.level >= 100 ? "danger" : "pending"}>
                            {esc.level}% · {esc.target_role}
                          </Badge>
                          {esc.escalated_to_username && (
                            <span className="text-muted-foreground">
                              @{esc.escalated_to_username}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-muted-foreground">{esc.reason}</p>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Operational Sidebar (1 col on desktop) */}
          <div className="space-y-3">
            {/* SLA Countdown & Public Delay Reason */}
            <Card data-testid="detail-sla-card">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-1.5 text-sm">
                  <Clock className="h-4 w-4 text-primary" />
                  {t("slaCountdownTitle")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <p
                  className={
                    slaDisplay.overdue
                      ? "font-mono text-sm font-bold text-red-600 dark:text-red-400"
                      : "font-mono text-sm font-bold text-foreground"
                  }
                  data-testid="detail-sla-timer"
                >
                  {slaDisplay.label}
                </p>
                {detail.sla_due_at && (
                  <p className="text-[11px] text-muted-foreground">
                    {t("slaDueAtLabel", {
                      date: dateFmt.format(new Date(detail.sla_due_at)),
                      hours: detail.sla_hours,
                    })}
                  </p>
                )}

                {detail.sla_paused_at && (
                  <div
                    className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs"
                    data-testid="detail-sla-paused-banner"
                  >
                    <p className="flex items-center gap-1 font-semibold text-amber-900 dark:text-amber-200">
                      <PauseCircle className="h-3.5 w-3.5 shrink-0" />
                      {t("slaPausedHeading")}
                    </p>
                    {detail.sla_pause_reason && (
                      <p className="mt-1 text-amber-950/90 dark:text-amber-100/90">
                        {detail.sla_pause_reason}
                      </p>
                    )}
                  </div>
                )}

                {detail.delay_reason && (
                  <div
                    className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs"
                    data-testid="detail-delay-reason"
                  >
                    <p className="flex items-center gap-1 font-semibold text-amber-900 dark:text-amber-200">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      {t("delayReasonHeading")}
                    </p>
                    <p className="mt-1 text-amber-950/90 dark:text-amber-100/90">
                      {detail.delay_reason}
                    </p>
                  </div>
                )}
                {detail.escalations && detail.escalations.length > 0 && (
                  <div className="space-y-1.5 border-t border-border/60 pt-2" data-testid="detail-escalations-list">
                    <p className="text-[11px] font-semibold text-foreground">
                      {t("escalationsTitle")}
                    </p>
                    {detail.escalations.map((esc) => (
                      <div
                        key={esc.id}
                        className="rounded-lg border border-border/70 bg-muted/30 p-2 text-[11px]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <Badge variant={esc.level >= 100 ? "danger" : "pending"}>
                            {esc.level}% · {esc.target_role}
                          </Badge>
                          {esc.escalated_to_username && (
                            <span className="text-muted-foreground">
                              @{esc.escalated_to_username}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-muted-foreground">{esc.reason}</p>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Assigned Worker & Masked Contact */}
            <Card data-testid="detail-worker-card">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-1.5 text-sm">
                  <Wrench className="h-4 w-4 text-primary" />
                  {t("workerCardTitle")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {detail.assigned_worker ? (
                  <div className="space-y-1.5">
                    <p className="font-semibold text-foreground">
                      {detail.assigned_worker.full_name}
                      {detail.assigned_worker.username && (
                        <span className="ml-1 font-normal text-muted-foreground">
                          @{detail.assigned_worker.username}
                        </span>
                      )}
                    </p>
                    {detail.assigned_worker.masked_phone && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="gap-1 font-mono text-[11px]">
                          <PhoneCall className="h-3 w-3" />
                          {detail.assigned_worker.masked_phone}
                        </Badge>
                        {detail.assigned_worker.proxy_call_hint && (
                          <Badge variant="secondary" className="text-[10px]">
                            {detail.assigned_worker.proxy_call_hint}
                          </Badge>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-muted-foreground">{t("workerUnassigned")}</p>
                )}
                {detail.department_name && (
                  <p className="text-[11px] text-muted-foreground">
                    {t("deptLabel", { dept: detail.department_name })}
                  </p>
                )}
                {detail.escalations && detail.escalations.length > 0 && (
                  <div className="space-y-1.5 border-t border-border/60 pt-2" data-testid="detail-escalations-list">
                    <p className="text-[11px] font-semibold text-foreground">
                      {t("escalationsTitle")}
                    </p>
                    {detail.escalations.map((esc) => (
                      <div
                        key={esc.id}
                        className="rounded-lg border border-border/70 bg-muted/30 p-2 text-[11px]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <Badge variant={esc.level >= 100 ? "danger" : "pending"}>
                            {esc.level}% · {esc.target_role}
                          </Badge>
                          {esc.escalated_to_username && (
                            <span className="text-muted-foreground">
                              @{esc.escalated_to_username}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-muted-foreground">{esc.reason}</p>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Staff Controls Panel */}
            {(isStaff || isWorker) && !detail.master_complaint_id && (
              <Card data-testid="detail-staff-panel">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-1.5 text-sm">
                    <Shield className="h-4 w-4 text-primary" />
                    {t("staffPanelTitle")}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 text-xs">
                  <form onSubmit={(e) => void handleUpdateStatus(e)} className="space-y-2">
                    <label htmlFor="detail-stage-select" className="block font-medium">
                      {t("updateStageLabel")}
                    </label>
                    <select
                      id="detail-stage-select"
                      value={nextStage}
                      onChange={(e) => setNextStage(e.target.value as ComplaintStage)}
                      data-testid="detail-stage-select"
                      className="h-9 w-full rounded-xl border border-border bg-background px-2.5 text-xs"
                    >
                      {workerStageOptions.map((st) => (
                        <option key={st} value={st}>
                          {stageLabel(st)}
                        </option>
                      ))}
                    </select>

                    {isStaff && (
                      <>
                        <label htmlFor="detail-delay-input" className="block font-medium">
                          {t("delayReasonInputLabel")}
                        </label>
                        <Input
                          id="detail-delay-input"
                          value={delayInput}
                          onChange={(e) => setDelayInput(e.target.value)}
                          placeholder={t("delayReasonPlaceholder")}
                          data-testid="detail-delay-input"
                          className="h-9 text-xs"
                        />
                      </>
                    )}

                    <Input
                      value={stageNoteInput}
                      onChange={(e) => setStageNoteInput(e.target.value)}
                      placeholder={t("stageNotePlaceholder")}
                      data-testid="detail-stage-note-input"
                      className="h-9 text-xs"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={savingStatus}
                      data-testid="detail-status-submit-btn"
                      className="w-full"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {savingStatus ? "..." : t("updateStageBtn")}
                    </Button>
                  </form>

                  {isStaff && (
                    <div className="space-y-2 border-t border-border pt-3" data-testid="detail-sla-controls">
                      <p className="font-medium">{t("slaControlsTitle")}</p>
                      {detail.sla_paused_at ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="default"
                          disabled={savingSlaPause}
                          onClick={() => void handleResumeSla()}
                          data-testid="detail-sla-resume-btn"
                          className="w-full"
                        >
                          <PlayCircle className="h-3.5 w-3.5" />
                          {t("slaResumeBtn")}
                        </Button>
                      ) : (
                        <form onSubmit={(e) => void handlePauseSla(e)} className="space-y-2">
                          <Input
                            value={pauseReason}
                            onChange={(e) => setPauseReason(e.target.value)}
                            placeholder={t("slaPausePlaceholder")}
                            data-testid="detail-sla-pause-input"
                            className="h-9 text-xs"
                          />
                          <Button
                            type="submit"
                            size="sm"
                            variant="outline"
                            disabled={savingSlaPause || pauseReason.trim().length < 4}
                            data-testid="detail-sla-pause-btn"
                            className="w-full"
                          >
                            <PauseCircle className="h-3.5 w-3.5" />
                            {t("slaPauseBtn")}
                          </Button>
                        </form>
                      )}
                    </div>
                  )}

                  {isStaff && (
                    <form
                      onSubmit={(e) => void handleAddNote(e)}
                      className="space-y-2 border-t border-border pt-3"
                    >
                      <label htmlFor="detail-note-input" className="block font-medium">
                        {t("addNoteTitle")}
                      </label>
                      <Input
                        id="detail-note-input"
                        value={noteInput}
                        onChange={(e) => setNoteInput(e.target.value)}
                        placeholder={t("notePlaceholder")}
                        data-testid="detail-note-input"
                        className="h-9 text-xs"
                      />
                      <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
                        <input
                          type="checkbox"
                          checked={noteInternal}
                          onChange={(e) => setNoteInternal(e.target.checked)}
                          data-testid="detail-note-internal-checkbox"
                          className="h-4 w-4 rounded border-border"
                        />
                        <span>{t("internalCheckboxLabel")}</span>
                      </label>
                      <Button
                        type="submit"
                        size="sm"
                        variant="outline"
                        disabled={savingNote || noteInput.trim().length < 2}
                        data-testid="detail-note-submit-btn"
                        className="w-full"
                      >
                        <MessageSquarePlus className="h-3.5 w-3.5" />
                        {savingNote ? "..." : t("addNoteBtn")}
                      </Button>
                    </form>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
