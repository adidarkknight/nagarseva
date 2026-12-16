"use client";

import * as React from "react";
import "leaflet/dist/leaflet.css";

interface LocationPickerMapProps {
  lat: number;
  lng: number;
  onChange: (nextLat: number, nextLng: number) => void;
  ariaLabel: string;
}

export default function LocationPickerMap({
  lat,
  lng,
  onChange,
  ariaLabel,
}: LocationPickerMapProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const mapRef = React.useRef<import("leaflet").Map | null>(null);
  const markerRef = React.useRef<import("leaflet").Marker | null>(null);
  const onChangeRef = React.useRef(onChange);

  React.useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  React.useEffect(() => {
    let active = true;
    const node = containerRef.current;
    if (!node) return;

    void (async () => {
      const L = await import("leaflet");
      if (!active || !node) return;

      const map = L.map(node, {
        center: [lat, lng],
        zoom: 14,
        zoomControl: true,
        attributionControl: true,
      });

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap",
      }).addTo(map);

      const pinIcon = L.divIcon({
        className: "nagarseva-leaflet-pin",
        html: `<div style="width:28px;height:28px;border-radius:9999px;background:#0f4c81;border:3px solid #ffffff;box-shadow:0 3px 10px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:9999px;background:#ffffff;"></div></div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const marker = L.marker([lat, lng], {
        draggable: true,
        icon: pinIcon,
      }).addTo(map);

      marker.on("dragend", () => {
        const pos = marker.getLatLng();
        onChangeRef.current(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
      });

      map.on("click", (ev: import("leaflet").LeafletMouseEvent) => {
        const nextLat = Number(ev.latlng.lat.toFixed(6));
        const nextLng = Number(ev.latlng.lng.toFixed(6));
        marker.setLatLng([nextLat, nextLng]);
        onChangeRef.current(nextLat, nextLng);
      });

      mapRef.current = map;
      markerRef.current = marker;

      // Ensure Leaflet recalculates tile bounds inside animated/flex wizard steps.
      setTimeout(() => {
        if (active) map.invalidateSize();
      }, 150);
    })();

    return () => {
      active = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markerRef.current = null;
      }
    };
    // Initialize map once; coordinate prop changes sync in the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;
    const current = marker.getLatLng();
    if (Math.abs(current.lat - lat) > 1e-5 || Math.abs(current.lng - lng) > 1e-5) {
      marker.setLatLng([lat, lng]);
      map.setView([lat, lng], map.getZoom(), { animate: true });
    }
  }, [lat, lng]);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label={ariaLabel}
      data-testid="wizard-leaflet-map"
      className="relative z-0 h-44 w-full overflow-hidden rounded-xl border border-border bg-muted sm:h-52"
    />
  );
}
