"use client";

import dynamic from "next/dynamic";
import * as React from "react";
import { Crosshair, MapPin, Search } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  type NominatimSearchResult,
  type WardSummary,
  searchNominatimPlaces,
} from "@/lib/api";

const DynamicLeafletMap = dynamic(() => import("./LocationPickerMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-44 w-full items-center justify-center rounded-xl border border-border bg-muted/40 text-xs text-muted-foreground sm:h-52">
      …
    </div>
  ),
});

interface LocationStepProps {
  cityName: string;
  centerLat: number;
  centerLng: number;
  lat: number;
  lng: number;
  wardNumber: number | null;
  addressText: string;
  wards: WardSummary[];
  onCoordsChange: (nextLat: number, nextLng: number) => void;
  onWardChange: (nextWard: number | null) => void;
  onAddressChange: (nextAddress: string) => void;
}

export function LocationStep({
  cityName,
  centerLat,
  centerLng,
  lat,
  lng,
  wardNumber,
  addressText,
  wards,
  onCoordsChange,
  onWardChange,
  onAddressChange,
}: LocationStepProps) {
  const t = useTranslations("wizard");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [searching, setSearching] = React.useState(false);
  const [gpsStatus, setGpsStatus] = React.useState<string | null>(null);
  const [results, setResults] = React.useState<NominatimSearchResult[]>([]);
  const [searchAttempted, setSearchAttempted] = React.useState(false);

  const handleSearch = async () => {
    const q = searchQuery.trim();
    if (q.length < 2) return;
    setSearching(true);
    setSearchAttempted(true);
    try {
      const localWardMatches: NominatimSearchResult[] = wards
        .filter(
          (w) =>
            w.name.toLowerCase().includes(q.toLowerCase()) ||
            String(w.ward_number) === q
        )
        .slice(0, 3)
        .map((w) => ({
          place_id: `ward-${w.ward_number}`,
          display_name: `${t("wardOptionLabel", { num: w.ward_number, name: w.name })} (${cityName})`,
          lat: w.center_lat,
          lng: w.center_lng,
        }));

      const remote = await searchNominatimPlaces(q, cityName);
      setResults([...localWardMatches, ...remote].slice(0, 5));
    } finally {
      setSearching(false);
    }
  };

  const handleUseGps = () => {
    setGpsStatus(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatus(t("gpsUnavailable"));
      return;
    }
    setGpsStatus(t("gpsLocating"));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onCoordsChange(
          Number(pos.coords.latitude.toFixed(6)),
          Number(pos.coords.longitude.toFixed(6))
        );
        setGpsStatus(t("gpsDetected"));
      },
      () => {
        setGpsStatus(t("gpsUnavailable"));
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const handleSelectWard = (val: string) => {
    if (!val) {
      onWardChange(null);
      return;
    }
    const parsed = Number.parseInt(val, 10);
    if (!Number.isFinite(parsed)) return;
    onWardChange(parsed);
    const matched = wards.find((w) => w.ward_number === parsed);
    if (matched) {
      onCoordsChange(matched.center_lat, matched.center_lng);
      if (!addressText.trim()) {
        onAddressChange(`${matched.name}, ${cityName}`);
      }
    }
  };

  return (
    <div className="space-y-3" data-testid="wizard-step-location">
      {/* Address Search + GPS Action */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleSearch();
              }
            }}
            placeholder={t("searchLocationPlaceholder")}
            aria-label={t("searchLocationPlaceholder")}
            data-testid="wizard-location-search-input"
            className="h-9 text-xs"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={searching || searchQuery.trim().length < 2}
            onClick={() => void handleSearch()}
            data-testid="wizard-location-search-btn"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t("searchBtn")}</span>
          </Button>
        </div>

        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={handleUseGps}
          data-testid="wizard-use-gps-btn"
        >
          <Crosshair className="h-3.5 w-3.5" />
          {t("useGpsBtn")}
        </Button>
      </div>

      {gpsStatus && (
        <p className="text-[11px] text-muted-foreground" data-testid="wizard-gps-status">
          {gpsStatus}
        </p>
      )}

      {results.length > 0 && (
        <div className="max-h-28 space-y-1 overflow-y-auto rounded-xl border border-border bg-muted/20 p-1.5">
          {results.map((r) => (
            <button
              key={String(r.place_id)}
              type="button"
              onClick={() => {
                onCoordsChange(Number(r.lat.toFixed(6)), Number(r.lng.toFixed(6)));
                onAddressChange(r.display_name.slice(0, 140));
                setResults([]);
              }}
              className="flex w-full items-start gap-1.5 rounded-lg px-2 py-1 text-left text-xs hover:bg-muted"
            >
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="line-clamp-2">{r.display_name}</span>
            </button>
          ))}
        </div>
      )}

      {searchAttempted && !searching && results.length === 0 && (
        <p className="text-[11px] text-muted-foreground">{t("noSearchResults")}</p>
      )}

      {/* Draggable OSM Leaflet Map */}
      <DynamicLeafletMap
        lat={lat}
        lng={lng}
        onChange={onCoordsChange}
        ariaLabel={t("mapAriaLabel")}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>{t("dragPinHint")}</span>
        <div className="flex items-center gap-2">
          <Badge variant="outline" data-testid="wizard-coords-badge">
            {lat.toFixed(4)}, {lng.toFixed(4)}
          </Badge>
          <button
            type="button"
            onClick={() => onCoordsChange(centerLat, centerLng)}
            className="underline hover:text-foreground"
          >
            {t("resetPinBtn")}
          </button>
        </div>
      </div>

      {/* Ward Picker + Address / Landmark */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="wizard-ward-select" className="text-xs font-medium">
            {t("wardLabel")}
          </label>
          <select
            id="wizard-ward-select"
            value={wardNumber ?? ""}
            onChange={(e) => handleSelectWard(e.target.value)}
            data-testid="wizard-ward-select"
            className="h-9 w-full rounded-xl border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">{t("wardAutoOption")}</option>
            {wards.map((w) => (
              <option key={w.id} value={w.ward_number}>
                {t("wardOptionLabel", { num: w.ward_number, name: w.name })}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="wizard-address-input" className="text-xs font-medium">
            {t("landmarkLabel")}
          </label>
          <Input
            id="wizard-address-input"
            value={addressText}
            onChange={(e) => onAddressChange(e.target.value)}
            placeholder={t("landmarkPlaceholder")}
            data-testid="wizard-address-input"
            className="h-9 text-xs"
            maxLength={300}
          />
        </div>
      </div>
    </div>
  );
}
