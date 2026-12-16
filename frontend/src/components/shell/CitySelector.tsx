"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, LocateFixed, MapPin } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import {
  type CitySummary,
  type DemoCityCode,
  FALLBACK_CITIES,
  fetchCities,
  getFallbackCity,
  resolveCityByGps,
  VALID_CITY_CODES,
} from "@/lib/api";
import { useShellStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export function CitySelector() {
  const locale = useLocale();
  const tCity = useTranslations("city");
  const tActions = useTranslations("actions");

  const cityCode = useShellStore((s) => s.cityCode);
  const setCityCode = useShellStore((s) => s.setCityCode);
  const cityModalOpen = useShellStore((s) => s.cityModalOpen);
  const setCityModalOpen = useShellStore((s) => s.setCityModalOpen);

  const [gpsStatus, setGpsStatus] = React.useState<string | null>(null);
  const [detectingGps, setDetectingGps] = React.useState(false);

  React.useEffect(() => {
    const saved = window.localStorage.getItem("nagarseva-city")?.toUpperCase();
    if (saved && VALID_CITY_CODES.has(saved)) {
      const fallback = getFallbackCity(saved);
      setCityCode(saved as DemoCityCode, fallback.data_quality);
    }
  }, [setCityCode]);

  React.useEffect(() => {
    window.localStorage.setItem("nagarseva-city", cityCode);
    document.cookie = `NS_CITY=${cityCode}; path=/; max-age=31536000; SameSite=Lax`;
  }, [cityCode]);

  const { data: cities = FALLBACK_CITIES } = useQuery<CitySummary[]>({
    queryKey: ["cities"],
    queryFn: () => fetchCities(cityCode, locale),
    initialData: FALLBACK_CITIES,
    staleTime: 60_000,
  });

  const activeCity = cities.find((c) => c.code === cityCode) ?? getFallbackCity(cityCode);

  const selectCity = (city: CitySummary) => {
    setCityCode(city.code as DemoCityCode, city.data_quality);
    setGpsStatus(null);
    setCityModalOpen(false);
  };

  const handleDetectGps = () => {
    if (!("geolocation" in navigator)) {
      setGpsStatus(tCity("gpsDenied"));
      return;
    }
    setDetectingGps(true);
    setGpsStatus(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const result = await resolveCityByGps(
            pos.coords.latitude,
            pos.coords.longitude,
            locale
          );
          if (result.matched && result.city) {
            setCityCode(result.city.code as DemoCityCode, result.city.data_quality);
            setGpsStatus(
              tCity("gpsMatched", {
                city: `${result.city.name} (${result.city.code})`,
                distance: String(result.distance_km ?? 0),
              })
            );
          } else {
            setCityCode(
              result.fallback_city.code as DemoCityCode,
              result.fallback_city.data_quality
            );
            setGpsStatus(
              tCity("gpsOutside", {
                city: `${result.fallback_city.name} (${result.fallback_city.code})`,
              })
            );
          }
        } catch {
          setGpsStatus(tCity("gpsDenied"));
        } finally {
          setDetectingGps(false);
        }
      },
      () => {
        setDetectingGps(false);
        setGpsStatus(tCity("gpsDenied"));
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  return (
    <>
      <div className="flex min-w-0 items-center gap-1.5">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setCityModalOpen(true)}
          aria-label={tCity("selectorLabel")}
          data-testid="city-selector-trigger"
          className="h-9 min-h-[36px] max-w-[145px] gap-1 px-2.5 sm:max-w-[240px]"
        >
          <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span className="truncate text-xs font-semibold">
            {activeCity.name} ({activeCity.code})
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </Button>

        {activeCity.data_quality === "synthetic" && (
          <Badge
            variant="pending"
            data-testid="demo-data-badge"
            className="hidden shrink-0 px-2 py-0.5 text-[10px] sm:inline-flex"
          >
            {tCity("demoDataBadge")}
          </Badge>
        )}
      </div>

      <Sheet
        open={cityModalOpen}
        onClose={() => setCityModalOpen(false)}
        title={tCity("modalTitle")}
        closeLabel={tActions("close")}
      >
        <p className="mb-3 text-xs text-muted-foreground">{tCity("modalSubtitle")}</p>

        <Button
          variant="secondary"
          size="sm"
          onClick={handleDetectGps}
          disabled={detectingGps}
          className="mb-3 w-full"
          data-testid="city-detect-gps"
        >
          <LocateFixed className="h-4 w-4" />
          <span>{detectingGps ? tCity("detecting") : tCity("detectGps")}</span>
        </Button>

        {gpsStatus && (
          <p className="mb-3 rounded-xl border border-border bg-muted/60 px-3 py-2 text-xs text-foreground">
            {gpsStatus}
          </p>
        )}

        <div className="space-y-2" role="radiogroup" aria-label={tCity("selectorLabel")}>
          {cities.map((c) => {
            const selected = c.code === cityCode;
            return (
              <button
                key={c.code}
                type="button"
                role="radio"
                aria-checked={selected}
                data-testid={`city-option-${c.code}`}
                onClick={() => selectCity(c)}
                className={cn(
                  "flex w-full items-start justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selected
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-card text-foreground hover:bg-muted"
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-semibold">
                      {c.name} ({c.code})
                    </span>
                    {c.data_quality === "synthetic" && (
                      <Badge variant="pending" className="px-1.5 py-0 text-[10px]">
                        {tCity("demoDataBadge")}
                      </Badge>
                    )}
                  </div>
                  <p className="truncate text-[11px] text-muted-foreground">{c.civic_body}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {c.state} · {tCity("wardsCount", { count: c.ward_count })}
                  </p>
                </div>
                {selected && <Check className="mt-1 h-4 w-4 shrink-0 text-primary" />}
              </button>
            );
          })}
        </div>
      </Sheet>
    </>
  );
}
