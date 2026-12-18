import fs from 'node:fs';
import path from 'node:path';
import { haversineMeters } from '../geo';

export interface NearbyPlace {
  id: string;
  name: string;
  type: 'hospital' | 'police' | 'fire_station' | 'toilet' | 'pharmacy' | 'water_atm' | 'bus_stop' | 'shelter' | 'municipal_office';
  lat: number;
  lng: number;
  distanceMeters: number;
  openNow: string;
  address: string;
  source: 'overpass_osm' | 'municipal_cache';
}

const nearbyCache = new Map<string, { items: Omit<NearbyPlace, 'distanceMeters'>[]; usedFallback: boolean; expiresAt: number }>();

export function clearMapsCache(): void {
  nearbyCache.clear();
}

export function parseOsmOpeningHours(rawHours?: string): { status: 'open' | 'closed' | 'unknown'; label: string } {
  if (!rawHours || !rawHours.trim()) return { status: 'unknown', label: 'Hours unknown' };
  const trimmed = rawHours.trim();
  if (/^24\/7|24x7$/i.test(trimmed)) return { status: 'open', label: '24x7' };
  const match = trimmed.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
  if (!match) return { status: 'unknown', label: trimmed };
  const now = new Date();
  const istMins = ((now.getUTCHours() * 60 + now.getUTCMinutes() + 330) % 1440);
  const start = Number(match[1]) * 60 + Number(match[2]);
  const end = Number(match[3]) * 60 + Number(match[4]);
  const isOpen = start <= end ? istMins >= start && istMins <= end : istMins >= start || istMins <= end;
  return { status: isOpen ? 'open' : 'closed', label: trimmed };
}

const SEEDED_INDORE_PLACES: Omit<NearbyPlace, 'distanceMeters'>[] = [
  { id: 'poi-1', name: 'MY Hospital (Maharaja Yeshwantrao)', type: 'hospital', lat: 22.7131, lng: 75.8819, openNow: '24x7', address: 'MYH Campus, CRP Line, Indore', source: 'municipal_cache' },
  { id: 'poi-2', name: 'Vijay Nagar Police Station', type: 'police', lat: 22.7524, lng: 75.8955, openNow: '24x7', address: 'AB Road, Vijay Nagar, Indore', source: 'municipal_cache' },
  { id: 'poi-3', name: 'Central Fire Station — Rajwada', type: 'fire_station', lat: 22.7198, lng: 75.8501, openNow: '24x7', address: 'Moti Tabela, Near Rajwada, Indore', source: 'municipal_cache' },
  { id: 'poi-4', name: 'IMC Smart Public Toilet — Palasia', type: 'toilet', lat: 22.7251, lng: 75.8852, openNow: '05:00-23:00', address: 'Palasia Square, Indore', source: 'municipal_cache' },
  { id: 'poi-5', name: 'Jal Board Water ATM — Bhagirathpura', type: 'water_atm', lat: 22.7431, lng: 75.8579, openNow: '06:00-22:00', address: 'Sector B Chowk, Bhagirathpura, Indore', source: 'municipal_cache' },
  { id: 'poi-6', name: 'Jan Aushadhi Kendra — Bhanwarkuan', type: 'pharmacy', lat: 22.6924, lng: 75.8682, openNow: '08:00-22:00', address: 'Bhanwarkuan Main Square, Indore', source: 'municipal_cache' },
  { id: 'poi-7', name: 'Rain Basera Night Shelter — Gangwal', type: 'shelter', lat: 22.7125, lng: 75.8398, openNow: '24x7', address: 'Near Gangwal Bus Stand, Indore', source: 'municipal_cache' },
  { id: 'poi-8', name: 'Indore Municipal Corporation HQ', type: 'municipal_office', lat: 22.7219, lng: 75.8617, openNow: '10:00-18:00', address: 'Narayan Singh Sapoot Marg, Shivaji Market', source: 'municipal_cache' },
  { id: 'poi-9', name: 'Water ATM — Khajrana Temple Rd', type: 'water_atm', lat: 22.7289, lng: 75.9089, openNow: '06:00-22:00', address: 'Khajrana Main Gate, Indore', source: 'municipal_cache' },
  { id: 'poi-10', name: 'Sarwate Central Bus Stand', type: 'bus_stop', lat: 22.7129, lng: 75.8705, openNow: '24x7', address: 'Sarwate Bus Stand, Chhoti Gwaltoli, Indore', source: 'municipal_cache' },
];

export async function findNearbyCivicPlacesWithMeta(params: {
  lat: number;
  lng: number;
  type?: string;
  radiusMeters?: number;
}): Promise<{ places: NearbyPlace[]; isMockFallback: boolean; source: 'overpass_osm' | 'municipal_cache' }> {
  const { lat, lng, type, radiusMeters = 4500 } = params;
  const tileKey = `${lat.toFixed(2)}:${lng.toFixed(2)}`;
  const cached = nearbyCache.get(tileKey);
  let basePlaces = cached && cached.expiresAt > Date.now() ? cached.items : undefined;
  let usedFallback = cached && cached.expiresAt > Date.now() ? cached.usedFallback : true;

  const mockForced =
    process.env.MAPS_MOCK_MODE === 'true' ||
    (process.env.MAPS_PROVIDER || '').toLowerCase() === 'mock';

  if (!basePlaces && !mockForced) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const q = `[out:json][timeout:4];(node["amenity"~"hospital|police|fire_station|toilets|pharmacy|drinking_water|townhall|bus_station"](around:${radiusMeters},${lat},${lng});node["highway"="bus_stop"](around:${radiusMeters},${lat},${lng}););out body 25;`;
      const res = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        body: q,
        signal: controller.signal,
      });
      if (res.ok) {
        const json = (await res.json()) as {
          elements?: Array<{ id: number; lat: number; lon: number; tags?: Record<string, string> }>;
        };
        const mapped: Omit<NearbyPlace, 'distanceMeters'>[] = (json.elements || [])
          .filter((el) => el.tags?.name)
          .map((el) => {
            const am = el.tags?.amenity || (el.tags?.highway === 'bus_stop' ? 'bus_stop' : 'municipal_office');
            const normType: NearbyPlace['type'] =
              am === 'hospital'
                ? 'hospital'
                : am === 'police'
                  ? 'police'
                  : am === 'fire_station'
                    ? 'fire_station'
                    : am === 'toilets'
                      ? 'toilet'
                      : am === 'pharmacy'
                        ? 'pharmacy'
                        : am === 'drinking_water'
                          ? 'water_atm'
                          : am === 'bus_stop' || am === 'bus_station'
                            ? 'bus_stop'
                            : 'municipal_office';
            return {
              id: `osm-${el.id}`,
              name: el.tags!.name!,
              type: normType,
              lat: el.lat,
              lng: el.lon,
              openNow: parseOsmOpeningHours(el.tags?.opening_hours).label,
              address: el.tags?.['addr:street'] || el.tags?.['addr:full'] || 'Indore OSM',
              source: 'overpass_osm' as const,
            };
          });
        usedFallback = mapped.length === 0;
        basePlaces = mapped.length >= 4 ? mapped : [...mapped, ...SEEDED_INDORE_PLACES];
        nearbyCache.set(tileKey, { items: basePlaces, usedFallback, expiresAt: Date.now() + 24 * 3600 * 1000 });
      }
    } catch {
      usedFallback = true;
    } finally {
      clearTimeout(timer);
    }
  }

  const protoPath = path.resolve(process.cwd(), 'data', 'prototype-dataset.json');
  let protoPois: Omit<NearbyPlace, 'distanceMeters'>[] = [];
  if (!mockForced && fs.existsSync(protoPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(protoPath, 'utf8')) as { pois?: Omit<NearbyPlace, 'distanceMeters'>[] };
      if (Array.isArray(parsed.pois)) protoPois = parsed.pois.slice(0, 40);
    } catch {
      // ignore malformed prototype file
    }
  }
  const list = basePlaces || [...SEEDED_INDORE_PLACES, ...protoPois];
  const places = list
    .filter((p) => !type || type === 'all' || p.type === type)
    .map((p) => ({
      ...p,
      distanceMeters: Math.round(haversineMeters({ lat, lng }, { lat: p.lat, lng: p.lng })),
    }))
    .sort((a, b) => a.distanceMeters - b.distanceMeters);

  return {
    places,
    isMockFallback: !basePlaces || usedFallback,
    source: !basePlaces || usedFallback ? 'municipal_cache' : 'overpass_osm',
  };
}

export async function findNearbyCivicPlaces(params: {
  lat: number;
  lng: number;
  type?: string;
  radiusMeters?: number;
}): Promise<NearbyPlace[]> {
  const res = await findNearbyCivicPlacesWithMeta(params);
  return res.places;
}
