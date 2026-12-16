"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudOff,
  RefreshCw,
  Send,
  ShieldCheck,
  ThumbsUp,
  Trash2,
  WifiOff,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { LocationStep } from "@/components/complaints/LocationStep";
import {
  MediaUploadPanel,
  type UploadedPhotoEntry,
} from "@/components/media/MediaUploadPanel";
import { VoiceRecorder } from "@/components/media/VoiceRecorder";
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
  type CategoryItem,
  type ComplaintDetailResponse,
  type DuplicateCandidateItem,
  type MediaUploadResponse,
  type WardSummary,
  createComplaint,
  fetchComplaintCategories,
  fetchCurrentCityDetail,
  findNearbyDuplicates,
  getFallbackCity,
  supportComplaint,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import {
  type QueuedComplaintDraft,
  buildComplaintPayload,
  clearActiveDraft,
  enqueueOfflineComplaint,
  listQueuedComplaints,
  loadActiveDraft,
  removeQueuedComplaint,
  saveActiveDraft,
  syncQueuedComplaints,
} from "@/lib/complaint-drafts";
import { useShellStore } from "@/lib/store";

type WizardStep = 1 | 2 | 3 | 4 | 5;

const STEPS: WizardStep[] = [1, 2, 3, 4, 5];

export function FileComplaintWizard() {
  const locale = useLocale();
  const t = useTranslations("wizard");
  const tAuth = useTranslations("auth");
  const tMedia = useTranslations("media");

  const user = useAuthStore((s) => s.user);
  const { cityCode, isOffline } = useShellStore();
  const fallbackCity = React.useMemo(() => getFallbackCity(cityCode), [cityCode]);

  const [step, setStep] = React.useState<WizardStep>(1);
  const [categories, setCategories] = React.useState<CategoryItem[]>([]);
  const [catsLoading, setCatsLoading] = React.useState(true);
  const [wards, setWards] = React.useState<WardSummary[]>([]);

  const [categoryCode, setCategoryCode] = React.useState("");
  const [subcategoryCode, setSubcategoryCode] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [isAnonymous, setIsAnonymous] = React.useState(false);
  const [severityFlag, setSeverityFlag] = React.useState(false);
  const [vulnerableAreaFlag, setVulnerableAreaFlag] = React.useState(false);
  const [photos, setPhotos] = React.useState<UploadedPhotoEntry[]>([]);
  const [voice, setVoice] = React.useState<MediaUploadResponse | null>(null);

  const [lat, setLat] = React.useState<number>(fallbackCity.center_lat);
  const [lng, setLng] = React.useState<number>(fallbackCity.center_lng);
  const [wardNumber, setWardNumber] = React.useState<number | null>(null);
  const [addressText, setAddressText] = React.useState("");

  const [queuedDrafts, setQueuedDrafts] = React.useState<QueuedComplaintDraft[]>([]);
  const [draftHydrated, setDraftHydrated] = React.useState(false);
  const [draftSavedNotice, setDraftSavedNotice] = React.useState(false);
  const [syncNotice, setSyncNotice] = React.useState<string | null>(null);
  const [syncing, setSyncing] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [submittedTicket, setSubmittedTicket] = React.useState<ComplaintDetailResponse | null>(null);
  const [dupMatches, setDupMatches] = React.useState<DuplicateCandidateItem[]>([]);
  const [dupLoading, setDupLoading] = React.useState(false);
  const [dupDismissed, setDupDismissed] = React.useState(false);
  const [linkedDuplicateId, setLinkedDuplicateId] = React.useState<string | null>(null);
  const [supportingDupId, setSupportingDupId] = React.useState<string | null>(null);
  const [supporterSuccessNotice, setSupporterSuccessNotice] = React.useState<string | null>(null);

  // Sync city center coordinates when active city changes unless user picked custom coords for same city.
  React.useEffect(() => {
    setLat(fallbackCity.center_lat);
    setLng(fallbackCity.center_lng);
    setWardNumber(null);
  }, [fallbackCity.center_lat, fallbackCity.center_lng, cityCode]);

  // Fetch localized categories and wards for active city.
  React.useEffect(() => {
    let active = true;
    setCatsLoading(true);
    void fetchComplaintCategories(cityCode, locale)
      .then((list) => {
        if (!active) return;
        setCategories(list);
      })
      .catch(() => {
        // Keep current categories if offline.
      })
      .finally(() => {
        if (active) setCatsLoading(false);
      });

    void fetchCurrentCityDetail(cityCode, locale)
      .then((detail) => {
        if (!active) return;
        setWards(detail.wards ?? []);
      })
      .catch(() => {
        if (active) setWards([]);
      });

    return () => {
      active = false;
    };
  }, [cityCode, locale]);

  // Restore saved active draft & queued offline complaints on mount.
  React.useEffect(() => {
    let active = true;
    void (async () => {
      const [activeDraft, queue] = await Promise.all([
        loadActiveDraft(),
        listQueuedComplaints(),
      ]);
      if (!active) return;
      setQueuedDrafts(queue);
      if (activeDraft && activeDraft.cityCode === cityCode) {
        if (activeDraft.categoryCode) setCategoryCode(activeDraft.categoryCode);
        if (activeDraft.subcategoryCode) setSubcategoryCode(activeDraft.subcategoryCode);
        if (activeDraft.title) setTitle(activeDraft.title);
        if (activeDraft.description) setDescription(activeDraft.description);
        setIsAnonymous(Boolean(activeDraft.isAnonymous));
        setSeverityFlag(Boolean(activeDraft.severityFlag));
        setVulnerableAreaFlag(Boolean(activeDraft.vulnerableAreaFlag));
        if (typeof activeDraft.lat === "number") setLat(activeDraft.lat);
        if (typeof activeDraft.lng === "number") setLng(activeDraft.lng);
        if (typeof activeDraft.wardNumber === "number") setWardNumber(activeDraft.wardNumber);
        if (activeDraft.addressText) setAddressText(activeDraft.addressText);
      }
      setDraftHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, [cityCode]);

  // Persist in-progress form fields automatically as an offline-safe local draft.
  React.useEffect(() => {
    if (!draftHydrated || submittedTicket) return;
    if (!categoryCode && !title && !description && !addressText) return;
    const timer = setTimeout(() => {
      void saveActiveDraft({
        categoryCode,
        subcategoryCode,
        title,
        description,
        isAnonymous,
        severityFlag,
        vulnerableAreaFlag,
        cityCode,
        lat,
        lng,
        wardNumber,
        addressText,
        updatedAt: new Date().toISOString(),
      }).then(() => {
        setDraftSavedNotice(true);
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [
    draftHydrated,
    submittedTicket,
    categoryCode,
    subcategoryCode,
    title,
    description,
    isAnonymous,
    severityFlag,
    vulnerableAreaFlag,
    cityCode,
    lat,
    lng,
    wardNumber,
    addressText,
  ]);

  const handleSyncQueue = React.useCallback(async () => {
    if (!user || isOffline || (typeof navigator !== "undefined" && !navigator.onLine)) return;
    setSyncing(true);
    setSyncNotice(null);
    try {
      const res = await syncQueuedComplaints((payload, draftCity, draftLang) =>
        createComplaint(payload, draftCity, draftLang)
      );
      setQueuedDrafts(res.remaining);
      if (res.synced > 0) {
        setSyncNotice(t("syncSuccess", { count: res.synced }));
      } else if (res.failed > 0) {
        setSyncNotice(t("syncPartialFail", { count: res.failed }));
      }
    } finally {
      setSyncing(false);
    }
  }, [user, isOffline, t]);

  // Auto-sync queued offline complaints when connectivity returns.
  React.useEffect(() => {
    const onOnline = () => {
      if (queuedDrafts.length > 0 && user) {
        void handleSyncQueue();
      }
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [queuedDrafts.length, user, handleSyncQueue]);

  const selectedCategory = React.useMemo(
    () => categories.find((c) => c.code === categoryCode) ?? null,
    [categories, categoryCode]
  );

  const selectedSubcategory = React.useMemo(
    () =>
      selectedCategory?.subcategories.find((s) => s.code === subcategoryCode) ?? null,
    [selectedCategory, subcategoryCode]
  );

  const mediaIds = React.useMemo(() => {
    const ids = photos.map((p) => p.media.id);
    if (voice) ids.push(voice.id);
    return ids;
  }, [photos, voice]);

  const voiceFallbackTitle = React.useMemo(() => {
    const catName = selectedCategory?.name || categoryCode || t("voiceDefaultCategory");
    return t("voiceDefaultTitle", { category: catName });
  }, [selectedCategory, categoryCode, t]);

  const voiceFallbackDescription = React.useMemo(
    () => t("voiceDefaultDescription"),
    [t]
  );

  const canAdvanceFromStep = (currentStep: WizardStep): boolean => {
    if (currentStep === 1) return Boolean(categoryCode);
    if (currentStep === 2) {
      const validText = title.trim().length >= 4 && description.trim().length >= 8;
      return validText || Boolean(voice);
    }
    return true;
  };

  const handleNext = () => {
    setErrorMsg(null);
    if (step === 1 && !categoryCode) {
      setErrorMsg(t("selectCategoryError"));
      return;
    }
    if (step === 2 && !canAdvanceFromStep(2)) {
      setErrorMsg(t("detailsRequiredError"));
      return;
    }
    if (step < 5) {
      setStep((step + 1) as WizardStep);
    }
  };

  const handleBack = () => {
    setErrorMsg(null);
    if (step > 1) {
      setStep((step - 1) as WizardStep);
    }
  };

  const buildCurrentPayload = () =>
    buildComplaintPayload({
      title,
      description,
      categoryCode,
      subcategoryCode,
      cityCode,
      lat,
      lng,
      wardNumber,
      addressText,
      isAnonymous,
      severityFlag,
      vulnerableAreaFlag,
      mediaIds,
      hasVoiceNote: Boolean(voice),
      voiceFallbackTitle,
      voiceFallbackDescription,
      lang: locale,
      linkedDuplicateId: linkedDuplicateId || dupMatches[0]?.id || null,
    });

  // Check for nearby duplicate open complaints automatically on Step 5 entry.
  React.useEffect(() => {
    if (step !== 5 || !user || !categoryCode || isOffline) {
      return;
    }
    let active = true;
    const effectiveTitle = title.trim().length >= 4 ? title.trim() : voiceFallbackTitle;
    const effectiveDesc =
      description.trim().length >= 8 ? description.trim() : voiceFallbackDescription;
    setDupLoading(true);
    setDupDismissed(false);
    setSupporterSuccessNotice(null);
    void findNearbyDuplicates(
      {
        category_code: categoryCode,
        title: effectiveTitle,
        description: effectiveDesc,
        city_code: cityCode,
        lat,
        lng,
        ward_number: wardNumber,
      },
      cityCode,
      locale
    )
      .then((res) => {
        if (!active) return;
        setDupMatches(res.matches.slice(0, 3));
      })
      .catch(() => {
        if (!active) return;
        setDupMatches([]);
      })
      .finally(() => {
        if (active) setDupLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    step,
    user,
    categoryCode,
    isOffline,
    title,
    description,
    voiceFallbackTitle,
    voiceFallbackDescription,
    cityCode,
    lat,
    lng,
    wardNumber,
    locale,
  ]);

  const handleSupportDuplicate = async (cand: DuplicateCandidateItem) => {
    setSupportingDupId(cand.id);
    setErrorMsg(null);
    try {
      const res = await supportComplaint(cand.id, cityCode, locale);
      setDupMatches((prev) =>
        prev.map((item) =>
          item.id === cand.id ? { ...item, supporter_count: res.supporter_count } : item
        )
      );
      const ptsSuffix =
        res.points_awarded > 0 ? ` (+${res.points_awarded} ${t("ptsUnit")})` : "";
      setSupporterSuccessNotice(`${res.message}${ptsSuffix}`);
      await clearActiveDraft();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : t("supportFailedError"));
    } finally {
      setSupportingDupId(null);
    }
  };

  const resetWizardForm = async () => {
    await clearActiveDraft();
    setStep(1);
    setCategoryCode("");
    setSubcategoryCode("");
    setTitle("");
    setDescription("");
    setIsAnonymous(false);
    setSeverityFlag(false);
    setVulnerableAreaFlag(false);
    setPhotos([]);
    setVoice(null);
    setWardNumber(null);
    setAddressText("");
    setLat(fallbackCity.center_lat);
    setLng(fallbackCity.center_lng);
    setDraftSavedNotice(false);
    setErrorMsg(null);
    setSubmittedTicket(null);
    setDupMatches([]);
    setDupDismissed(false);
    setLinkedDuplicateId(null);
    setSupporterSuccessNotice(null);
  };

  const handleSaveOfflineDraft = async () => {
    setErrorMsg(null);
    if (!categoryCode || !canAdvanceFromStep(2)) {
      setErrorMsg(t("detailsRequiredError"));
      return;
    }
    const payload = buildCurrentPayload();
    await enqueueOfflineComplaint({ payload, cityCode, lang: locale });
    const nextQueue = await listQueuedComplaints();
    setQueuedDrafts(nextQueue);
    setSyncNotice(t("queuedOfflineNotice"));
    await clearActiveDraft();
  };

  const handleSubmit = async () => {
    setErrorMsg(null);
    if (!categoryCode || !canAdvanceFromStep(2)) {
      setErrorMsg(t("detailsRequiredError"));
      return;
    }
    const payload = buildCurrentPayload();

    const browserOffline =
      isOffline || (typeof navigator !== "undefined" && navigator.onLine === false);
    if (browserOffline) {
      await enqueueOfflineComplaint({ payload, cityCode, lang: locale });
      setQueuedDrafts(await listQueuedComplaints());
      setSyncNotice(t("queuedOfflineNotice"));
      await clearActiveDraft();
      return;
    }

    setSubmitting(true);
    try {
      const created = await createComplaint(payload, cityCode, locale);
      await clearActiveDraft();
      setSubmittedTicket(created);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.detail);
      } else {
        // Network error -> save safely in offline outbox.
        await enqueueOfflineComplaint({ payload, cityCode, lang: locale });
        setQueuedDrafts(await listQueuedComplaints());
        setSyncNotice(t("queuedOfflineNotice"));
        await clearActiveDraft();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDiscardQueued = async (draftId: string) => {
    const next = await removeQueuedComplaint(draftId);
    setQueuedDrafts(next);
  };

  if (!user) {
    return (
      <Card className="w-full max-w-md" data-testid="wizard-signin-card">
        <CardHeader>
          <CardTitle className="text-base">{t("title")}</CardTitle>
          <CardDescription>{tMedia("signInRequired")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {queuedDrafts.length > 0 && (
            <Badge variant="outline" data-testid="wizard-offline-count-signedout">
              {t("offlineDraftsCount", { count: queuedDrafts.length })}
            </Badge>
          )}
          <Link href="/auth" className="block">
            <Button className="w-full" data-testid="wizard-signin-cta">
              {tAuth("signInCta")}
            </Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  if (submittedTicket) {
    return (
      <div className="flex h-full items-center justify-center overflow-y-auto p-1">
        <Card className="w-full max-w-lg" data-testid="wizard-success-card">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              <CardTitle className="text-base">{t("successTitle")}</CardTitle>
            </div>
            <CardDescription className="text-xs">{t("successSubtitle")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
              <p className="text-[11px] text-muted-foreground">{t("ticketIdLabel")}</p>
              <Link
                href={`/complaints/${submittedTicket.id}`}
                className="font-mono text-lg font-bold tracking-wide text-primary hover:underline"
                data-testid="wizard-ticket-id"
              >
                {submittedTicket.ticket_id}
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/20 p-3">
              <div>
                <p className="text-[11px] text-muted-foreground">{t("wardLabel")}</p>
                <p className="font-medium">
                  {submittedTicket.ward_number
                    ? `${submittedTicket.ward_number} · ${submittedTicket.ward_name ?? ""}`
                    : t("wardUnassigned")}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">{t("departmentLabel")}</p>
                <p className="font-medium">{submittedTicket.department_name || "-"}</p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">{t("slaLabel")}</p>
                <p className="font-medium">
                  {t("slaHoursValue", { hours: submittedTicket.sla_hours })}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">{t("priorityLabel")}</p>
                <Badge variant="secondary">{submittedTicket.priority_band}</Badge>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Link href="/complaints" className="flex-1">
                <Button variant="outline" className="w-full" data-testid="wizard-view-complaints-btn">
                  {t("viewComplaintsBtn")}
                </Button>
              </Link>
              <Button
                type="button"
                className="flex-1"
                onClick={() => void resetWizardForm()}
                data-testid="wizard-file-another-btn"
              >
                {t("fileAnotherBtn")}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const stepLabels: Record<WizardStep, string> = {
    1: t("step1Label"),
    2: t("step2Label"),
    3: t("step3Label"),
    4: t("step4Label"),
    5: t("step5Label"),
  };

  return (
    <div className="flex h-full flex-col gap-2.5 overflow-hidden" data-testid="file-complaint-wizard">
      {/* Compact Step Header + Draft / Offline Sync Strip */}
      <div className="shrink-0 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label={t("stepsAria")}>
            {STEPS.map((s) => {
              const active = step === s;
              const completed = step > s;
              return (
                <button
                  key={s}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    if (s <= step || canAdvanceFromStep(step)) {
                      setErrorMsg(null);
                      setStep(s);
                    }
                  }}
                  data-testid={`wizard-step-tab-${s}`}
                  className={
                    active
                      ? "inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground shadow-sm"
                      : completed
                      ? "inline-flex items-center gap-1 rounded-full bg-emerald-600/15 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300"
                      : "inline-flex items-center gap-1 rounded-full bg-muted px-2 py-1 text-[11px] text-muted-foreground"
                  }
                >
                  <span>{s}.</span>
                  <span className={active ? "inline" : "hidden sm:inline"}>{stepLabels[s]}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            {draftSavedNotice && (
              <Badge variant="outline" className="text-[10px]" data-testid="wizard-draft-saved-badge">
                {t("draftSavedLocally")}
              </Badge>
            )}
          </div>
        </div>

        {user.account_state !== "approved" && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {t("verificationNotice")}
            </span>
            <Link href="/kyc" className="font-semibold underline">
              {t("completeKycLink")}
            </Link>
          </div>
        )}

        {(queuedDrafts.length > 0 || isOffline || syncNotice) && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs"
            data-testid="wizard-offline-banner"
          >
            <div className="flex min-w-0 items-center gap-2">
              {isOffline ? (
                <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              ) : (
                <CloudOff className="h-3.5 w-3.5 shrink-0 text-primary" />
              )}
              <span className="truncate font-medium">
                {syncNotice ||
                  (queuedDrafts.length > 0
                    ? t("offlineDraftsCount", { count: queuedDrafts.length })
                    : t("offlineModeActive"))}
              </span>
            </div>
            {queuedDrafts.length > 0 && (
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={syncing || isOffline}
                  onClick={() => void handleSyncQueue()}
                  data-testid="wizard-sync-drafts-btn"
                  className="h-7 px-2 text-[11px]"
                >
                  <RefreshCw className={`h-3 w-3 ${syncing ? "animate-spin" : ""}`} />
                  {syncing ? t("syncingBtn") : t("syncNowBtn")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => void handleDiscardQueued(queuedDrafts[0].draftId)}
                  aria-label={t("discardDraftBtn")}
                  className="h-7 px-1.5 text-[11px] text-destructive"
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Scrollable Step Body inside Fixed 100dvh Shell */}
      <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
        {errorMsg && (
          <div
            className="mb-3 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300"
            data-testid="wizard-error-banner"
          >
            {errorMsg}
          </div>
        )}

        {/* STEP 1: CATEGORY & SUBCATEGORY */}
        {step === 1 && (
          <div className="space-y-3" data-testid="wizard-step-category">
            {catsLoading && categories.length === 0 ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {[1, 2, 3, 4].map((idx) => (
                  <div key={idx} className="h-16 animate-pulse rounded-xl bg-muted" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {categories.map((cat) => {
                  const selected = categoryCode === cat.code;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setCategoryCode(cat.code);
                        setSubcategoryCode("");
                        setErrorMsg(null);
                      }}
                      data-testid={`wizard-cat-${cat.code}`}
                      className={
                        selected
                          ? "flex flex-col items-start gap-1 rounded-xl border-2 border-primary bg-primary/5 p-3 text-left transition-colors"
                          : "flex flex-col items-start gap-1 rounded-xl border border-border bg-card p-3 text-left hover:bg-muted/40 transition-colors"
                      }
                    >
                      <span className="text-xs font-semibold">{cat.name}</span>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        <Badge variant="outline" className="text-[10px]">
                          <Clock className="mr-1 h-2.5 w-2.5" />
                          {t("slaHoursValue", { hours: cat.sla_hours })}
                        </Badge>
                        <span>{cat.default_department_code}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {selectedCategory && selectedCategory.subcategories.length > 0 && (
              <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3">
                <p className="text-xs font-semibold">{t("subcategoryLabel")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {selectedCategory.subcategories.map((sub) => {
                    const active = subcategoryCode === sub.code;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => {
                          setSubcategoryCode(active ? "" : sub.code);
                          if (!active && sub.severity_flag) setSeverityFlag(true);
                        }}
                        data-testid={`wizard-sub-${sub.code}`}
                        className={
                          active
                            ? "rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground"
                            : "rounded-full border border-border bg-background px-3 py-1 text-xs hover:bg-muted"
                        }
                      >
                        {sub.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 2: DETAILS, VOICE NOTE & ANONYMOUS TOGGLE */}
        {step === 2 && (
          <div className="space-y-3" data-testid="wizard-step-details">
            <div className="space-y-1">
              <label htmlFor="wizard-title-input" className="text-xs font-semibold">
                {t("titleLabel")}
              </label>
              <Input
                id="wizard-title-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t("titlePlaceholder")}
                maxLength={200}
                data-testid="wizard-title-input"
                className="text-xs"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="wizard-desc-input" className="text-xs font-semibold">
                {t("descriptionLabel")}
              </label>
              <textarea
                id="wizard-desc-input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t("descriptionPlaceholder")}
                maxLength={4000}
                rows={3}
                data-testid="wizard-description-input"
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
              />
              {voice && (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300" data-testid="wizard-voice-only-ready">
                  {t("voiceOnlyReady")}
                </p>
              )}
            </div>

            <VoiceRecorder value={voice} onChange={setVoice} />

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-border bg-card p-2.5 text-xs">
                <input
                  type="checkbox"
                  checked={isAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                  data-testid="wizard-anonymous-toggle"
                  className="mt-0.5"
                />
                <span>
                  <span className="block font-semibold">{t("anonymousLabel")}</span>
                  <span className="text-[11px] text-muted-foreground">{t("anonymousHint")}</span>
                </span>
              </label>

              <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-border bg-card p-2.5 text-xs">
                <input
                  type="checkbox"
                  checked={severityFlag}
                  onChange={(e) => setSeverityFlag(e.target.checked)}
                  data-testid="wizard-severity-toggle"
                  className="mt-0.5"
                />
                <span>
                  <span className="block font-semibold">{t("severityLabel")}</span>
                  <span className="text-[11px] text-muted-foreground">{t("severityHint")}</span>
                </span>
              </label>

              <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-border bg-card p-2.5 text-xs">
                <input
                  type="checkbox"
                  checked={vulnerableAreaFlag}
                  onChange={(e) => setVulnerableAreaFlag(e.target.checked)}
                  data-testid="wizard-vulnerable-toggle"
                  className="mt-0.5"
                />
                <span>
                  <span className="block font-semibold">{t("vulnerableLabel")}</span>
                  <span className="text-[11px] text-muted-foreground">{t("vulnerableHint")}</span>
                </span>
              </label>
            </div>
          </div>
        )}

        {/* STEP 3: PHOTOS (MAX 5 COMPRESSED + EXIF-STRIPPED) */}
        {step === 3 && (
          <div className="space-y-2" data-testid="wizard-step-media">
            <MediaUploadPanel
              embedded
              showVoice={false}
              photos={photos}
              onPhotosChange={setPhotos}
              voice={voice}
              onVoiceChange={setVoice}
            />
            {voice && (
              <div className="flex items-center justify-between rounded-xl border border-border bg-muted/20 px-3 py-2 text-xs">
                <span>{t("voiceAttachedSummary", { sec: voice.duration_seconds ?? 0 })}</span>
                <Badge variant="secondary">{tMedia("privateSignedBadge")}</Badge>
              </div>
            )}
          </div>
        )}

        {/* STEP 4: LOCATION PICKER (GPS, LEAFLET DRAG-PIN, SEARCH, WARD) */}
        {step === 4 && (
          <LocationStep
            cityName={fallbackCity.name}
            centerLat={fallbackCity.center_lat}
            centerLng={fallbackCity.center_lng}
            lat={lat}
            lng={lng}
            wardNumber={wardNumber}
            addressText={addressText}
            wards={wards}
            onCoordsChange={(nextLat, nextLng) => {
              setLat(nextLat);
              setLng(nextLng);
            }}
            onWardChange={setWardNumber}
            onAddressChange={setAddressText}
          />
        )}

        {/* STEP 5: REVIEW & SUBMIT */}
        {step === 5 && (
          <div className="space-y-3" data-testid="wizard-step-review">
            {dupLoading && (
              <div
                className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
                data-testid="wizard-dup-checking"
              >
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                <span>{t("checkingDuplicates")}</span>
              </div>
            )}

            {!dupLoading && dupMatches.length > 0 && !dupDismissed && (
              <Card
                className="border-amber-500/50 bg-amber-500/10"
                data-testid="wizard-duplicate-alert"
              >
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-1.5 text-sm text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    {t("duplicateAlertTitle")}
                  </CardTitle>
                  <CardDescription className="text-xs text-amber-900/80 dark:text-amber-200/80">
                    {t("duplicateAlertSubtitle")}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {dupMatches.map((cand) => (
                    <div
                      key={cand.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-background/90 p-2.5"
                      data-testid={`wizard-dup-candidate-${cand.ticket_id}`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] font-semibold">
                            {cand.ticket_id}
                          </span>
                          <Badge variant="outline">
                            {t("similarityPct", { pct: Math.round(cand.similarity_score * 100) })}
                          </Badge>
                          {cand.distance_meters !== null && (
                            <Badge variant="secondary">
                              {t("distanceMShort", { val: Math.round(cand.distance_meters) })}
                            </Badge>
                          )}
                        </div>
                        <p className="line-clamp-1 font-medium text-foreground">{cand.title}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {t("supportersCountShort", { count: cand.supporter_count })}
                        </p>
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        disabled={supportingDupId === cand.id}
                        onClick={() => void handleSupportDuplicate(cand)}
                        data-testid={`wizard-dup-support-${cand.ticket_id}`}
                        className="shrink-0"
                      >
                        <ThumbsUp className="h-3.5 w-3.5" />
                        {supportingDupId === cand.id ? "..." : t("supportInsteadBtn")}
                      </Button>
                    </div>
                  ))}

                  {supporterSuccessNotice && (
                    <div
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-2 text-emerald-800 dark:text-emerald-200"
                      data-testid="wizard-dup-supported-notice"
                    >
                      <span className="font-medium">{supporterSuccessNotice}</span>
                      <Link href="/complaints" className="font-semibold underline">
                        {t("viewComplaintsBtn")}
                      </Link>
                    </div>
                  )}

                  <div className="flex justify-end pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setLinkedDuplicateId(dupMatches[0]?.id ?? null);
                        setDupDismissed(true);
                      }}
                      data-testid="wizard-dup-file-anyway-btn"
                    >
                      {t("fileAnywayBtn")}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            {dupDismissed && dupMatches[0] && (
              <div
                className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground"
                data-testid="wizard-dup-linked-badge"
              >
                <span>{t("linkedRelatedTicket", { ticketId: dupMatches[0].ticket_id })}</span>
                <button
                  type="button"
                  onClick={() => setDupDismissed(false)}
                  className="font-medium text-primary underline"
                >
                  {t("showSimilarBtn")}
                </button>
              </div>
            )}

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">{t("reviewTitle")}</CardTitle>
                <CardDescription className="text-xs">{t("reviewSubtitle")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="default">{selectedCategory?.name || categoryCode}</Badge>
                  {selectedSubcategory && (
                    <Badge variant="secondary">{selectedSubcategory.name}</Badge>
                  )}
                  {isAnonymous && (
                    <Badge variant="outline">
                      <ShieldCheck className="mr-1 h-3 w-3" />
                      {t("anonymousLabel")}
                    </Badge>
                  )}
                  {severityFlag && <Badge variant="danger">{t("severityLabel")}</Badge>}
                </div>

                <div className="rounded-xl border border-border bg-muted/20 p-2.5 space-y-1">
                  <p className="font-semibold" data-testid="wizard-review-title">
                    {title.trim().length >= 4 ? title.trim() : voiceFallbackTitle}
                  </p>
                  <p className="text-muted-foreground">
                    {description.trim().length >= 8
                      ? description.trim()
                      : voiceFallbackDescription}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/20 p-2.5">
                  <div>
                    <p className="text-[11px] text-muted-foreground">{t("mediaSummaryLabel")}</p>
                    <p className="font-medium">
                      {tMedia("draftSavedInfo", {
                        images: photos.length,
                        voices: voice ? 1 : 0,
                      })}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">{t("locationSummaryLabel")}</p>
                    <p className="font-medium">
                      {lat.toFixed(4)}, {lng.toFixed(4)}
                      {wardNumber ? ` · ${t("wardShort", { num: wardNumber })}` : ""}
                    </p>
                  </div>
                </div>

                {addressText.trim() && (
                  <p className="text-[11px] text-muted-foreground">
                    {t("landmarkLabel")}: {addressText}
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      {/* Bottom Wizard Navigation Bar */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border pt-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={step === 1 || submitting}
          onClick={handleBack}
          data-testid="wizard-back-btn"
        >
          <ChevronLeft className="h-4 w-4" />
          {t("backBtn")}
        </Button>

        {step < 5 ? (
          <Button
            type="button"
            size="sm"
            onClick={handleNext}
            data-testid="wizard-next-btn"
          >
            {t("nextBtn")}
            <ChevronRight className="h-4 w-4" />
          </Button>
        ) : (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={submitting}
              onClick={() => void handleSaveOfflineDraft()}
              data-testid="wizard-save-offline-btn"
            >
              <CloudOff className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t("saveOfflineBtn")}</span>
              <span className="sm:hidden">{t("saveOfflineShort")}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={submitting}
              onClick={() => void handleSubmit()}
              data-testid="wizard-submit-btn"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? t("submittingBtn") : t("submitBtn")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
