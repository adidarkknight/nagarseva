"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  FileUp,
  Lock,
  ShieldAlert,
  ShieldCheck,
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
import {
  ApiError,
  completeDigiLockerCallback,
  fetchKycStatus,
  fetchMe,
  type KycDocType,
  type KycStartResponse,
  startKycVerification,
  uploadKycDocument,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";

const FULL_AADHAAR_RE = /\d{4}[\s-]?\d{4}[\s-]?\d{4}/;

export function KycVerificationCard() {
  const tKyc = useTranslations("kyc");
  const queryClient = useQueryClient();

  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const setUser = useAuthStore((s) => s.setUser);

  const [mode, setMode] = React.useState<"digilocker" | "manual">("digilocker");
  const [docType, setDocType] = React.useState<KycDocType>(
    user?.role === "worker" ? "employee_id" : "aadhaar"
  );
  const [docLast4, setDocLast4] = React.useState("");
  const [dpdpConsent, setDpdpConsent] = React.useState(false);
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [pendingSession, setPendingSession] = React.useState<KycStartResponse | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = React.useState(false);

  const { data: kycStatus, refetch: refetchStatus } = useQuery({
    queryKey: ["kyc-status", user?.id],
    queryFn: fetchKycStatus,
    enabled: Boolean(accessToken),
  });

  const validateDocInputs = (): string | null => {
    if (!dpdpConsent) {
      return tKyc("dpdpConsentRequired");
    }
    const raw = docLast4.trim();
    const compact = raw.replace(/[\s-]+/g, "");
    if (FULL_AADHAAR_RE.test(raw) || /^\d{12}$/.test(compact)) {
      return tKyc("last4ErrorAadhaarFull");
    }
    if (docType === "aadhaar" && !/^\d{4}$/.test(compact)) {
      return tKyc("last4ErrorLength");
    }
    if (compact.length < 4) {
      return tKyc("last4ErrorLength");
    }
    return null;
  };

  const syncUserAndStatus = async () => {
    const [freshUser] = await Promise.all([fetchMe(), refetchStatus()]);
    setUser(freshUser);
    queryClient.invalidateQueries({ queryKey: ["kyc-status"] });
  };

  const handleStartDigiLocker = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const err = validateDocInputs();
    if (err) {
      setFeedback({ type: "err", text: err });
      return;
    }
    setBusy(true);
    try {
      const res = await startKycVerification({
        doc_type: docType,
        doc_last4: docLast4.replace(/[\s-]+/g, ""),
        provider: "digilocker",
        dpdp_consent: true,
      });
      setPendingSession(res);
      setFeedback({ type: "ok", text: res.message });
      await refetchStatus();
    } catch (eObj) {
      setFeedback({
        type: "err",
        text: eObj instanceof ApiError ? eObj.detail : String(eObj),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteCallback = async (code: "mock-ok" | "mock-fail") => {
    if (!pendingSession) return;
    setFeedback(null);
    setBusy(true);
    try {
      const res = await completeDigiLockerCallback({
        state: pendingSession.provider_ref,
        code,
        doc_type: docType,
        doc_last4: docLast4.replace(/[\s-]+/g, "").slice(-4),
      });
      setPendingSession(null);
      setFeedback({ type: res.approved ? "ok" : "err", text: res.message });
      await syncUserAndStatus();
    } catch (eObj) {
      setFeedback({
        type: "err",
        text: eObj instanceof ApiError ? eObj.detail : String(eObj),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleManualUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const err = validateDocInputs();
    if (err) {
      setFeedback({ type: "err", text: err });
      return;
    }
    if (!selectedFile) {
      setFeedback({ type: "err", text: tKyc("fileHint") });
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("doc_type", docType);
      fd.append("doc_last4", docLast4.replace(/[\s-]+/g, ""));
      fd.append("dpdp_consent", "true");
      fd.append("file", selectedFile);

      await uploadKycDocument(fd);
      setSelectedFile(null);
      setFeedback({ type: "ok", text: tKyc("statusUnderReview") });
      await syncUserAndStatus();
    } catch (eObj) {
      setFeedback({
        type: "err",
        text: eObj instanceof ApiError ? eObj.detail : String(eObj),
      });
    } finally {
      setBusy(false);
    }
  };

  const latestStatus = kycStatus?.latest_status;
  const retentionDays = kycStatus?.retention_days ?? 30;

  const statusBadgeVariant =
    user?.is_verified || latestStatus === "approved"
      ? "resolved"
      : latestStatus === "rejected"
        ? "danger"
        : "pending";

  const statusLabel =
    user?.is_verified || latestStatus === "approved"
      ? tKyc("statusVerified")
      : latestStatus === "under_review"
        ? tKyc("statusUnderReview")
        : latestStatus === "rejected"
          ? tKyc("statusRejected")
          : tKyc("statusNotSubmitted");

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden">
      <Card className="shrink-0">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4 text-primary" />
                {tKyc("title")}
              </CardTitle>
              <CardDescription className="text-xs">{tKyc("subtitle")}</CardDescription>
            </div>
            <Badge variant={statusBadgeVariant} data-testid="kyc-status-badge">
              {statusLabel}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-2 pt-0">
          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Lock className="h-3.5 w-3.5 shrink-0 text-primary" />
            {tKyc("retentionNotice", { days: retentionDays })}
          </p>
          {user?.role === "worker" && (
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-900 dark:text-amber-200">
              {tKyc("workerNotice")}
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto lg:grid-cols-2">
        <Card className="flex flex-col">
          <CardHeader className="pb-2">
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={mode === "digilocker" ? "default" : "outline"}
                onClick={() => setMode("digilocker")}
                data-testid="kyc-mode-digilocker"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {tKyc("tabDigiLocker")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={mode === "manual" ? "default" : "outline"}
                onClick={() => setMode("manual")}
                data-testid="kyc-mode-manual"
              >
                <FileUp className="h-3.5 w-3.5" />
                {tKyc("tabManualUpload")}
              </Button>
            </div>
          </CardHeader>

          <CardContent className="space-y-3">
            <form
              onSubmit={mode === "digilocker" ? handleStartDigiLocker : handleManualUpload}
              className="space-y-3"
            >
              <div>
                <label className="mb-1 block text-xs font-medium" htmlFor="kyc-doc-type">
                  {tKyc("docTypeLabel")}
                </label>
                <select
                  id="kyc-doc-type"
                  data-testid="kyc-doc-type"
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as KycDocType)}
                  className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
                >
                  <option value="aadhaar">{tKyc("docAadhaarLast4")}</option>
                  <option value="pan">{tKyc("docPan")}</option>
                  <option value="driving_licence">{tKyc("docDrivingLicence")}</option>
                  <option value="voter_id">{tKyc("docVoterId")}</option>
                  <option value="ration_card">{tKyc("docRationCard")}</option>
                  <option value="employee_id">{tKyc("docEmployeeId")}</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium" htmlFor="kyc-last4">
                  {tKyc("last4Label")}
                </label>
                <Input
                  id="kyc-last4"
                  data-testid="kyc-last4-input"
                  value={docLast4}
                  onChange={(e) => setDocLast4(e.target.value)}
                  placeholder={docType === "aadhaar" ? "4321" : "1234"}
                  maxLength={24}
                  autoComplete="off"
                />
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {docType === "aadhaar" ? tKyc("last4HintAadhaar") : tKyc("last4HintOther")}
                </p>
              </div>

              {mode === "manual" && (
                <div>
                  <label className="mb-1 block text-xs font-medium" htmlFor="kyc-file-input">
                    {tKyc("fileLabel")}
                  </label>
                  <input
                    id="kyc-file-input"
                    data-testid="kyc-file-input"
                    type="file"
                    accept="image/jpeg,image/png,application/pdf"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                    className="block w-full rounded-xl border border-input bg-background px-3 py-2 text-xs"
                  />
                  <p className="mt-1 text-[11px] text-muted-foreground">{tKyc("fileHint")}</p>
                </div>
              )}

              <label className="flex items-start gap-2 rounded-xl border border-border bg-muted/30 p-2.5 text-xs">
                <input
                  type="checkbox"
                  data-testid="kyc-dpdp-checkbox"
                  checked={dpdpConsent}
                  onChange={(e) => setDpdpConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-primary"
                />
                <span>{tKyc("dpdpConsentBox")}</span>
              </label>

              {feedback && (
                <div
                  data-testid="kyc-feedback"
                  className={
                    feedback.type === "ok"
                      ? "rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200"
                      : "rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-800 dark:text-red-200"
                  }
                >
                  {feedback.text}
                </div>
              )}

              <Button
                type="submit"
                disabled={busy}
                className="w-full"
                data-testid={mode === "digilocker" ? "kyc-start-btn" : "kyc-upload-btn"}
              >
                {busy
                  ? tKyc("submitting")
                  : mode === "digilocker"
                    ? tKyc("startDigiLockerBtn")
                    : tKyc("uploadSubmitBtn")}
              </Button>
            </form>

            {pendingSession && (
              <div className="space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-3">
                <p className="text-xs font-medium">{pendingSession.provider_ref}</p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() => handleCompleteCallback("mock-ok")}
                    data-testid="kyc-complete-demo-btn"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {tKyc("completeDigiLockerBtn")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => handleCompleteCallback("mock-fail")}
                    data-testid="kyc-fail-demo-btn"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    {tKyc("simulateFailBtn")}
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="flex flex-col">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <ShieldAlert className="h-4 w-4 text-primary" />
              {tKyc("recordsTitle")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {!kycStatus?.records.length ? (
              <p className="text-xs text-muted-foreground">{tKyc("noRecords")}</p>
            ) : (
              kycStatus.records.map((rec) => (
                <div
                  key={rec.id}
                  data-testid="kyc-record-row"
                  className="rounded-xl border border-border bg-muted/30 px-3 py-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold">
                      {rec.doc_type.toUpperCase()} · ****{rec.doc_last4 || "----"}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline">{rec.provider}</Badge>
                      <Badge
                        variant={
                          rec.status === "approved"
                            ? "resolved"
                            : rec.status === "rejected"
                              ? "danger"
                              : "pending"
                        }
                      >
                        {rec.status}
                      </Badge>
                    </div>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {new Date(rec.created_at).toLocaleString()}
                    {rec.purged_at
                      ? ` · ${tKyc("purgedBadge")}`
                      : rec.purge_after
                        ? ` · ${tKyc("purgeScheduled", {
                            date: new Date(rec.purge_after).toLocaleDateString(),
                          })}`
                        : ""}
                  </p>
                  {rec.rejection_reason && (
                    <p className="mt-1 text-[11px] text-red-700 dark:text-red-300">
                      {tKyc("rejectionReasonPrefix", { reason: rec.rejection_reason })}
                    </p>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
