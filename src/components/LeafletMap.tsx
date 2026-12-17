import React, { useEffect, useRef } from 'react';
import L from 'leaflet';

export interface MapMarkerItem {
  id: string;
  lat: number;
  lng: number;
  label: string;
  color?: string;
  radius?: number;
}

export interface MapPolygonItem {
  id: string;
  label: string;
  points: Array<{ lat: number; lng: number }>;
  fillColor: string;
  strokeColor?: string;
  fillOpacity?: number;
  onClick?: () => void;
}

interface LeafletMapProps {
  center: [number, number];
  zoom?: number;
  className?: string;
  interactivePin?: boolean;
  onPickLocation?: (lat: number, lng: number) => void;
  markers?: MapMarkerItem[];
  polygons?: MapPolygonItem[];
  polyline?: Array<[number, number]>;
  heatmapCircles?: Array<{ lat: number; lng: number; intensity: number; color: string }>;
}

export const LeafletMap: React.FC<LeafletMapProps> = ({
  center,
  zoom = 13,
  className = 'h-64 w-full rounded-xl',
  interactivePin = false,
  onPickLocation,
  markers = [],
  polygons = [],
  polyline,
  heatmapCircles = [],
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const pinRef = useRef<L.CircleMarker | null>(null);
  const onPickRef = useRef(onPickLocation);
  onPickRef.current = onPickLocation;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center,
      zoom,
      zoomControl: true,
      attributionControl: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    if (interactivePin) {
      const pin = L.circleMarker(center, {
        radius: 10,
        color: '#0F3D5E',
        weight: 3,
        fillColor: '#14B8A6',
        fillOpacity: 0.95,
      }).addTo(map);
      pinRef.current = pin;

      map.on('click', (e: L.LeafletMouseEvent) => {
        pin.setLatLng(e.latlng);
        onPickRef.current?.(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
      });
    }

    const resizeTimer = setTimeout(() => map.invalidateSize(), 150);

    return () => {
      clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      pinRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    if (pinRef.current) {
      pinRef.current.setLatLng(center);
    }

    for (const poly of polygons) {
      const latlngs = poly.points.map((p) => [p.lat, p.lng] as [number, number]);
      const layer = L.polygon(latlngs, {
        color: poly.strokeColor || poly.fillColor,
        weight: 2,
        fillColor: poly.fillColor,
        fillOpacity: poly.fillOpacity ?? 0.35,
      });
      layer.bindTooltip(poly.label, { sticky: true });
      if (poly.onClick) layer.on('click', poly.onClick);
      layer.addTo(group);
    }

    for (const h of heatmapCircles) {
      L.circle([h.lat, h.lng], {
        radius: 750 + h.intensity * 8,
        stroke: false,
        fillColor: h.color,
        fillOpacity: 0.38,
      }).addTo(group);
    }

    if (polyline && polyline.length > 1) {
      L.polyline(polyline, { color: '#0284C7', weight: 4, dashArray: '6, 6' }).addTo(group);
    }

    for (const m of markers) {
      const marker = L.circleMarker([m.lat, m.lng], {
        radius: m.radius || 8,
        color: '#FFFFFF',
        weight: 2,
        fillColor: m.color || '#0F3D5E',
        fillOpacity: 0.95,
      });
      marker.bindPopup(m.label);
      marker.addTo(group);
    }
  }, [center, markers, polygons, polyline, heatmapCircles]);

  useEffect(() => {
    if (mapRef.current) {
      mapRef.current.setView(center, mapRef.current.getZoom(), { animate: true });
    }
  }, [center[0], center[1]]);

  return <div ref={containerRef} className={`${className} border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800`} />;
};
