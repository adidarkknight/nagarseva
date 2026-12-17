"use client";

import * as React from "react";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Filter,
  Flame,
  GitMerge,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
  ThumbsUp,
  UserCheck,
  X,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Link } from "@/i18n/routing";
import {
  ApiError,
  type CategoryItem,
  type ComplaintSort,
  type ComplaintSummary,
  type WardSummary,
  fetchComplaintCategories,
  fetchComplaints,
  fetchCurrentCityDetail,
  getFallbackCity,
  mergeComplaint,
  recomputeCityPriorities,
  supportComplaint,
  unsupportComplaint,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { useShellStore } from "@/lib/store";

type DatePreset = "all" | "24h" | "7d" | "30d";

const PAGE_SIZE = 12;

function bandVariant(band: string): "danger" | "pending" | "default" | "outline" {
  if (band === "critical") return "danger";
  if (band === "high") return "pending";
  if (band === "medium") return "default";
  return "outline";
}

function statusVariant(st: string): "resolved" | "danger" | "pending" | "secondary" | "outline" {
  if (st === "resolved" || st === "closed") return "resolved";
  if (st === "escalated" || st === "reopened") return "danger";
  if (st === "in_progress" || st === "assigned") return "pending";
  return "secondary";
}

export function ComplaintFeed() {
  const locale = useLocale();
  const t = useTranslations("feed");
  const tNav = useTranslations("nav");
  const tDetail = useTranslations("detail");
  const { cityCode } = useShellStore();
  const user = useAuthStore((s) => s.user);
  const fallbackCity = React.useMemo(() => getFallbackCity(cityCode), [cityCode]);

  const [categories, setCategories] = React.useState<CategoryItem[]>([]);
  const [wards, setWards] = React.useState<WardSummary[]>([]);

  const [searchInput, setSearchInput] = React.useState("");
  const [appliedSearch, setAppliedSearch] = React.useState("");
  const [categoryCode, setCategoryCode] = React.useState("");
  const [wardNumber, setWardNumber] = React.useState<number | null>(null);
  const [statusFilter, setStatusFilter] = React.useState("");
  const [priorityBand, setPriorityBand] = React.useState("");
  const [datePreset, setDatePreset] = React.useState<DatePreset>("all");
  const [mineOnly, setMineOnly] = React.useState(false);
  const [unconfirmedOnly, setUnconfirmedOnly] = React.useState(false);
  const [nearMeCoords, setNearMeCoords] = React.useState<{ lat: number; lng: number } | null>(null);
  const [sort, setSort] = React.useState<ComplaintSort>("priority");
  const [page, setPage] = React.useState(1);
  const [filtersOpen, setFiltersOpen] = React.useState(false);

  const [items, setItems] = React.useState<ComplaintSummary[]>([]);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [recomputing, setRecomputing] = React.useState(false);
  const [supportingId, setSupportingId] = React.useState<string | null>(null);
  const [mergeSource, setMergeSource] = React.useState<ComplaintSummary | null>(null);
  const [mergeCandidates, setMergeCandidates] = React.useState<ComplaintSummary[]>([]);
  const [mergeTargetId, setMergeTargetId] = React.useState("");
  const [mergeNote, setMergeNote] = React.useState("");
  const [merging, setMerging] = React.useState(false);
  const [mergeError, setMergeError] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = React.useState<string | null>(null);

  const isStaff =
    user?.role === "admin" || user?.role === "super_admin" || user?.role === "dept_officer";

  React.useEffect(() => {
    setPage(1);
    setWardNumber(null);
    setNearMeCoords(null);
  }, [cityCode]);

  React.useEffect(() => {
    let active = true;
    void fetchComplaintCategories(cityCode, locale)
      .then((cats) => {
        if (active) setCategories(cats);
      })
      .catch(() => {});

    void fetchCurrentCityDetail(cityCode, locale)
      .then((detail) => {
        if (active) setWards(detail.wards ?? []);
      })
      .catch(() => {
        if (active) setWards([]);
      });
    return () => {
      active = false;
    };
  }, [cityCode, locale]);

  const dateFromIso = React.useMemo(() => {
    if (datePreset === "all") return undefined;
    const hours = datePreset === "24h" ? 24 : datePreset === "7d" ? 24 * 7 : 24 * 30;
    return new Date(Date.now() - hours * 3600 * 1000).toISOString();
  }, [datePreset]);

  const loadFeed = React.useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchComplaints(
        {
          cityCode,
          categoryCode: categoryCode || undefined,
          wardNumber,
          status: statusFilter || undefined,
          priorityBand: priorityBand || undefined,
          q: appliedSearch || undefined,
          mine: mineOnly && Boolean(user),
          unconfirmedOnly: unconfirmedOnly && isStaff,
          dateFrom: dateFromIso,
          lat: nearMeCoords?.lat ?? null,
          lng: nearMeCoords?.lng ?? null,
          radiusMeters: nearMeCoords ? 2500 : undefined,
          sort,
          page,
          pageSize: PAGE_SIZE,
        },
        locale
      );
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : t("loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [
    cityCode,
    categoryCode,
    wardNumber,
    statusFilter,
    priorityBand,
    appliedSearch,
    mineOnly,
    unconfirmedOnly,
    isStaff,
    user,
    dateFromIso,
    nearMeCoords,
    sort,
    page,
    locale,
    t,
  ]);

  React.useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const activeFilterCount = [
    Boolean(categoryCode),
    wardNumber !== null,
    Boolean(statusFilter),
    Boolean(priorityBand),
    datePreset !== "all",
    mineOnly,
    unconfirmedOnly,
    nearMeCoords !== null,
    Boolean(appliedSearch),
  ].filter(Boolean).length;

  const handleToggleNearMe = () => {
    setNoticeMsg(null);
    if (nearMeCoords) {
      setNearMeCoords(null);
      setPage(1);
      return;
    }
    if (typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setNearMeCoords({
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
          });
          setPage(1);
        },
        () => {
          setNearMeCoords({ lat: fallbackCity.center_lat, lng: fallbackCity.center_lng });
          setNoticeMsg(t("nearMeCityFallback", { city: fallbackCity.name }));
          setPage(1);
        },
        { timeout: 3500 }
      );
    } else {
      setNearMeCoords({ lat: fallbackCity.center_lat, lng: fallbackCity.center_lng });
      setNoticeMsg(t("nearMeCityFallback", { city: fallbackCity.name }));
      setPage(1);
    }
  };

  const handleResetFilters = () => {
    setSearchInput("");
    setAppliedSearch("");
    setCategoryCode("");
    setWardNumber(null);
    setStatusFilter("");
    setPriorityBand("");
    setDatePreset("all");
    setMineOnly(false);
    setUnconfirmedOnly(false);
    setNearMeCoords(null);
    setSort("priority");
    setPage(1);
    setNoticeMsg(null);
  };

  const handleRecompute = async () => {
    setRecomputing(true);
    setNoticeMsg(null);
    try {
      const res = await recomputeCityPriorities(cityCode);
      setNoticeMsg(t("recomputedCount", { count: res.updated }));
      await loadFeed();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : t("loadFailed"));
    } finally {
      setRecomputing(false);
    }
  };

  const handleToggleSupport = async (item: ComplaintSummary) => {
    if (!user) {
      setNoticeMsg(t("signInToSupport"));
      return;
    }
    setSupportingId(item.id);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = item.viewer_has_supported
        ? await unsupportComplaint(item.id, cityCode, locale)
        : await supportComplaint(item.id, cityCode, locale);
      setItems((prev) =>
        prev.map((c) =>
          c.id === res.complaint_id || c.id === item.id
            ? {
                ...c,
                viewer_has_supported: res.supported,
                supporter_count: res.supporter_count,
                priority_score: res.priority_score,
                priority_band: res.priority_band,
              }
            : c
        )
      );
      const ptsSuffix =
        res.points_awarded > 0 ? ` (+${res.points_awarded} ${t("ptsShort")})` : "";
      setNoticeMsg(`${res.message}${ptsSuffix}`);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : t("loadFailed"));
    } finally {
      setSupportingId(null);
    }
  };

  const handleOpenMerge = (source: ComplaintSummary) => {
    setMergeSource(source);
    setMergeNote("");
    setMergeError(null);
    const localCands = items.filter((c) => c.id !== source.id && !c.master_complaint_id);
    setMergeCandidates(localCands);
    setMergeTargetId(localCands[0]?.id ?? "");
    void fetchComplaints({ cityCode, pageSize: 30, sort: "newest" }, locale)
      .then((res) => {
        const remoteCands = res.items.filter(
          (c) => c.id !== source.id && !c.master_complaint_id
        );
        if (remoteCands.length > 0) {
          setMergeCandidates(remoteCands);
          setMergeTargetId((prev) =>
            remoteCands.some((c) => c.id === prev) ? prev : remoteCands[0].id
          );
        }
      })
      .catch(() => {
        // Keep current visible candidates on transient fetch failure.
      });
  };

  const handleConfirmMerge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mergeSource || !mergeTargetId.trim()) return;
    setMerging(true);
    setMergeError(null);
    try {
      const res = await mergeComplaint(
        mergeSource.id,
        { target_master_id: mergeTargetId.trim(), note: mergeNote.trim() || null },
        cityCode,
        locale
      );
      setMergeSource(null);
      setNoticeMsg(res.message);
      await loadFeed();
    } catch (err) {
      setMergeError(err instanceof ApiError ? err.detail : t("mergeFailed"));
    } finally {
      setMerging(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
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

  const bandLabel = (band: string) => {
    if (band === "critical") return t("bandCritical");
    if (band === "high") return t("bandHigh");
    if (band === "medium") return t("bandMedium");
    return t("bandLow");
  };

  const statusLabel = (st: string) => {
    const map: Record<string, string> = {
      submitted: t("statusSubmitted"),
      assigned: t("statusAssigned"),
      in_progress: t("statusInProgress"),
      citizen_verification: t("statusCitizenVerification"),
      resolved: t("statusResolved"),
      reopened: t("statusReopened"),
      escalated: t("statusEscalated"),
    };
    return map[st] ?? st;
  };

  return (
    <div className="flex h-full flex-col gap-2.5 overflow-hidden" data-testid="complaint-feed">
      {/* Top Search + Sort + Filter Controls */}
      <div className="shrink-0 space-y-2 rounded-2xl border border-border bg-card p-2.5">
        <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
          <div className="flex w-full min-w-0 items-center gap-1.5 sm:w-auto sm:flex-1">
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  setAppliedSearch(searchInput.trim());
                  setPage(1);
                }
              }}
              placeholder={t("searchPlaceholder")}
              aria-label={t("searchPlaceholder")}
              data-testid="feed-search-input"
              className="h-9 min-w-0 flex-1 text-xs"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setAppliedSearch(searchInput.trim());
                setPage(1);
              }}
              aria-label={t("searchBtn")}
              data-testid="feed-search-btn"
              className="shrink-0"
            >
              <Search className="h-3.5 w-3.5" />
            </Button>
          </div>

          <div className="flex w-full min-w-0 items-center gap-1.5 sm:w-auto">
            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as ComplaintSort);
                setPage(1);
              }}
              aria-label={t("sortAria")}
              data-testid="feed-sort-select"
              className="h-9 min-w-0 flex-1 truncate rounded-xl border border-input bg-background px-2.5 text-xs font-medium leading-normal focus:outline-none focus:ring-2 focus:ring-ring sm:w-44 sm:flex-none"
            >
              <option value="priority">{t("sortPriority")}</option>
              <option value="most_supported">{t("sortSupported")}</option>
              <option value="newest">{t("sortNewest")}</option>
              <option value="oldest_pending">{t("sortOldestPending")}</option>
            </select>

            <Button
              type="button"
              size="sm"
              variant={filtersOpen || activeFilterCount > 0 ? "secondary" : "outline"}
              onClick={() => setFiltersOpen((v) => !v)}
              data-testid="feed-toggle-filters-btn"
              className="shrink-0 md:hidden"
            >
              <Filter className="h-3.5 w-3.5" />
              <span>
                {t("filtersBtn")}
                {activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
              </span>
            </Button>
          </div>
        </div>

        {/* Multi-filter grid: always open on md+ (2 rows x 3 cols), collapsible on mobile */}
        <div
          className={
            filtersOpen
              ? "grid grid-cols-1 gap-1.5 sm:grid-cols-2 md:grid-cols-3"
              : "hidden md:grid md:grid-cols-3 md:gap-1.5"
          }
          data-testid="feed-filters-panel"
        >
          <select
            value={categoryCode}
            onChange={(e) => {
              setCategoryCode(e.target.value);
              setPage(1);
            }}
            aria-label={t("filterCategory")}
            data-testid="feed-filter-category"
            className="h-8 w-full min-w-0 truncate rounded-xl border border-input bg-background pl-2 pr-6 text-xs leading-normal"
          >
            <option value="">{t("allCategories")}</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.code}>
                {cat.name}
              </option>
            ))}
          </select>

          <select
            value={wardNumber ?? ""}
            onChange={(e) => {
              const val = e.target.value;
              setWardNumber(val ? Number.parseInt(val, 10) : null);
              setPage(1);
            }}
            aria-label={t("filterWard")}
            data-testid="feed-filter-ward"
            className="h-8 w-full min-w-0 truncate rounded-xl border border-input bg-background pl-2 pr-6 text-xs leading-normal"
          >
            <option value="">{t("allWards")}</option>
            {wards.map((w) => (
              <option key={w.id} value={w.ward_number}>
                {t("wardOption", { num: w.ward_number, name: w.name })}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label={t("filterStatus")}
            data-testid="feed-filter-status"
            className="h-8 w-full min-w-0 truncate rounded-xl border border-input bg-background pl-2 pr-6 text-xs leading-normal"
          >
            <option value="">{t("allStatuses")}</option>
            <option value="submitted">{t("statusSubmitted")}</option>
            <option value="assigned">{t("statusAssigned")}</option>
            <option value="in_progress">{t("statusInProgress")}</option>
            <option value="citizen_verification">{t("statusCitizenVerification")}</option>
            <option value="resolved">{t("statusResolved")}</option>
            <option value="reopened">{t("statusReopened")}</option>
            <option value="escalated">{t("statusEscalated")}</option>
          </select>

          <select
            value={priorityBand}
            onChange={(e) => {
              setPriorityBand(e.target.value);
              setPage(1);
            }}
            aria-label={t("filterPriority")}
            data-testid="feed-filter-priority"
            className="h-8 w-full min-w-0 truncate rounded-xl border border-input bg-background pl-2 pr-6 text-xs leading-normal"
          >
            <option value="">{t("allPriorities")}</option>
            <option value="critical">{t("bandCritical")}</option>
            <option value="high">{t("bandHigh")}</option>
            <option value="medium">{t("bandMedium")}</option>
            <option value="low">{t("bandLow")}</option>
          </select>

          <select
            value={datePreset}
            onChange={(e) => {
              setDatePreset(e.target.value as DatePreset);
              setPage(1);
            }}
            aria-label={t("filterDate")}
            data-testid="feed-filter-date"
            className="h-8 w-full min-w-0 truncate rounded-xl border border-input bg-background pl-2 pr-6 text-xs leading-normal"
          >
            <option value="all">{t("dateAll")}</option>
            <option value="24h">{t("date24h")}</option>
            <option value="7d">{t("date7d")}</option>
            <option value="30d">{t("date30d")}</option>
          </select>

          <Button
            type="button"
            size="sm"
            variant={nearMeCoords ? "default" : "outline"}
            onClick={handleToggleNearMe}
            data-testid="feed-near-me-btn"
            className="h-8 w-full min-w-0 px-2 text-xs"
          >
            <Navigation className="h-3 w-3 shrink-0" />
            <span className="truncate">{t("nearMeBtn")}</span>
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <div className="flex flex-wrap items-center gap-2">
            <span data-testid="feed-total-count">{t("totalCount", { count: total })}</span>
            {user && (
              <button
                type="button"
                onClick={() => {
                  setMineOnly((v) => !v);
                  setPage(1);
                }}
                data-testid="feed-mine-toggle"
                className={
                  mineOnly
                    ? "inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 font-medium text-primary-foreground"
                    : "inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 hover:bg-muted"
                }
              >
                <UserCheck className="h-3 w-3" />
                {t("myComplaintsBtn")}
              </button>
            )}
            {isStaff && (
              <button
                type="button"
                onClick={() => {
                  setUnconfirmedOnly((v) => !v);
                  setPage(1);
                }}
                data-testid="feed-unconfirmed-toggle"
                className={
                  unconfirmedOnly
                    ? "inline-flex items-center gap-1 rounded-full bg-amber-600 px-2 py-0.5 font-medium text-white"
                    : "inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 hover:bg-muted"
                }
              >
                <Clock className="h-3 w-3" />
                {t("unconfirmedAuditBtn")}
              </button>
            )}
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={handleResetFilters}
                data-testid="feed-clear-filters-btn"
                className="inline-flex items-center gap-1 text-primary underline"
              >
                <X className="h-3 w-3" />
                {t("clearFiltersBtn")}
              </button>
            )}
          </div>

          {isStaff && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={recomputing}
              onClick={() => void handleRecompute()}
              data-testid="feed-recompute-btn"
              className="h-6 px-2 text-[11px]"
            >
              <RefreshCw className={`h-3 w-3 ${recomputing ? "animate-spin" : ""}`} />
              {t("recomputeBtn")}
            </Button>
          )}
        </div>

        {noticeMsg && (
          <p className="text-[11px] text-primary" data-testid="feed-notice">
            {noticeMsg}
          </p>
        )}
      </div>

      {/* Scrollable Feed Area inside 100dvh Shell */}
      <div className="min-h-0 flex-1 overflow-y-auto pr-0.5" data-testid="feed-scroll-area">
        {errorMsg && (
          <div className="mb-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2" data-testid="feed-loading">
            {[1, 2, 3, 4].map((idx) => (
              <div key={idx} className="h-36 animate-pulse rounded-2xl border border-border bg-muted/50" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <Card className="mx-auto max-w-md" data-testid="feed-empty-state">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">{t("emptyTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs text-muted-foreground">
              <p>{t("emptySubtitle")}</p>
              <Link href="/file" className="inline-block">
                <Button size="sm">+ {tNav("file")}</Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2" data-testid="feed-cards-grid">
            {items.map((item) => (
              <Card
                key={item.id}
                data-testid={`feed-card-${item.ticket_id}`}
                className="flex flex-col justify-between overflow-hidden"
              >
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={bandVariant(item.priority_band)}>
                        <Flame className="h-3 w-3" />
                        {bandLabel(item.priority_band)} · {Math.round(item.priority_score)}
                      </Badge>
                      <Badge variant={statusVariant(item.status)}>
                        {statusLabel(item.status)}
                      </Badge>
                    </div>
                    <Link
                      href={`/complaints/${item.id}`}
                      data-testid={`feed-open-${item.ticket_id}`}
                      className="font-mono text-[11px] font-semibold text-primary hover:underline"
                    >
                      {item.ticket_id}
                    </Link>
                  </div>
                  <CardTitle className="line-clamp-1 pt-1 text-sm">
                    <Link href={`/complaints/${item.id}`} className="hover:underline">
                      {item.title}
                    </Link>
                  </CardTitle>
                </CardHeader>

                <CardContent className="space-y-2.5 text-xs">
                  <div className="flex gap-2.5">
                    {item.thumbnail_url && (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={item.thumbnail_url}
                        alt={item.title}
                        className="h-14 w-14 shrink-0 rounded-xl border border-border object-cover"
                      />
                    )}
                    <p className="line-clamp-2 min-w-0 flex-1 text-muted-foreground">
                      {item.description}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <Badge variant="outline">{item.category_name}</Badge>
                    {item.ward_number && (
                      <Badge variant="outline">
                        <MapPin className="mr-0.5 h-3 w-3" />
                        {t("wardBadge", { num: item.ward_number })}
                      </Badge>
                    )}
                    {item.distance_meters !== null && (
                      <Badge variant="secondary">
                        {item.distance_meters < 1000
                          ? t("distanceM", { val: Math.round(item.distance_meters) })
                          : t("distanceKm", { val: (item.distance_meters / 1000).toFixed(1) })}
                      </Badge>
                    )}
                    {item.master_ticket_id && (
                      <Badge
                        variant="secondary"
                        data-testid={`feed-merged-badge-${item.ticket_id}`}
                      >
                        <GitMerge className="mr-0.5 h-3 w-3" />
                        {t("mergedIntoBadge", { ticketId: item.master_ticket_id })}
                      </Badge>
                    )}
                    {item.unconfirmed_closure && (
                      <Badge
                        variant="pending"
                        data-testid={`feed-unconfirmed-badge-${item.ticket_id}`}
                      >
                        {tDetail("unconfirmedBadge")}
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-[11px] text-muted-foreground">
                    <div className="flex items-center gap-2">
                      <span>
                        {item.is_anonymous || !item.reporter_username
                          ? t("anonymousAuthor")
                          : `@${item.reporter_username}`}
                      </span>
                      <span>·</span>
                      <span>{dateFmt.format(new Date(item.created_at))}</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={supportingId === item.id}
                        onClick={() => void handleToggleSupport(item)}
                        aria-pressed={Boolean(item.viewer_has_supported)}
                        data-testid={`feed-support-btn-${item.ticket_id}`}
                        className={
                          item.viewer_has_supported
                            ? "inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 font-semibold text-primary-foreground transition-colors"
                            : "inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 font-medium text-foreground transition-colors hover:bg-muted"
                        }
                      >
                        <ThumbsUp className="h-3 w-3" />
                        <span>{item.viewer_has_supported ? t("supportedBtn") : t("supportPlusOne")}</span>
                        <span>·</span>
                        <span data-testid={`feed-support-count-${item.ticket_id}`}>
                          {item.supporter_count}
                        </span>
                      </button>
                      {isStaff && !item.master_complaint_id && (
                        <button
                          type="button"
                          onClick={() => handleOpenMerge(item)}
                          data-testid={`feed-merge-open-${item.ticket_id}`}
                          className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 font-medium text-foreground hover:bg-muted"
                        >
                          <GitMerge className="h-3 w-3" />
                          <span>{t("mergeBtn")}</span>
                        </button>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {t("slaShort", { hours: item.sla_hours })}
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Pagination Footer inside Panel */}
      {total > 0 && (
        <div
          className="flex shrink-0 items-center justify-between gap-2 border-t border-border pt-1.5 text-xs"
          data-testid="feed-pagination"
        >
          <span className="text-muted-foreground">
            {t("pageOf", { page, total: totalPages })}
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              data-testid="feed-prev-btn"
              className="h-8 px-2.5"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              {t("prevBtn")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              data-testid="feed-next-btn"
              className="h-8 px-2.5"
            >
              {t("nextBtn")}
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* Staff Merge Duplicate Modal */}
      {mergeSource && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          data-testid="feed-merge-modal"
          role="dialog"
          aria-modal="true"
        >
          <Card className="w-full max-w-md shadow-xl">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-1.5 text-sm">
                  <GitMerge className="h-4 w-4 text-primary" />
                  {t("mergeModalTitle")}
                </CardTitle>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setMergeSource(null)}
                  className="h-7 w-7 p-0"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                {t("mergeSourceLabel", {
                  ticketId: mergeSource.ticket_id,
                  title: mergeSource.title,
                })}
              </p>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleConfirmMerge(e)} className="space-y-3 text-xs">
                <div className="space-y-1">
                  <label htmlFor="merge-master-select" className="font-medium">
                    {t("mergeMasterSelectLabel")}
                  </label>
                  <select
                    id="merge-master-select"
                    value={mergeTargetId}
                    onChange={(e) => setMergeTargetId(e.target.value)}
                    data-testid="feed-merge-master-select"
                    className="h-9 w-full rounded-xl border border-border bg-background px-2.5 text-xs"
                    required
                  >
                    <option value="">{t("mergeSelectPlaceholder")}</option>
                    {mergeCandidates.map((cand) => (
                      <option key={cand.id} value={cand.id}>
                        {cand.ticket_id} — {cand.title.slice(0, 48)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="merge-note-input" className="font-medium">
                    {t("mergeNoteLabel")}
                  </label>
                  <Input
                    id="merge-note-input"
                    value={mergeNote}
                    onChange={(e) => setMergeNote(e.target.value)}
                    placeholder={t("mergeNotePlaceholder")}
                    data-testid="feed-merge-note-input"
                    className="h-9 text-xs"
                  />
                </div>

                {mergeError && (
                  <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 text-red-700 dark:text-red-300">
                    {mergeError}
                  </p>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={merging}
                    onClick={() => setMergeSource(null)}
                  >
                    {t("cancelBtn")}
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={merging || !mergeTargetId}
                    data-testid="feed-merge-confirm-btn"
                  >
                    {merging ? "..." : t("mergeConfirmBtn")}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
