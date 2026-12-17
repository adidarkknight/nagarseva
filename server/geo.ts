import { APP_CONFIG } from './config';

export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_METERS = 6371000;

export function haversineMeters(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Ray-casting point-in-polygon for ward resolution (PostGIS ST_Contains equivalent)
export function pointInPolygon(point: LatLng, polygon: LatLng[]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].lng;
    const yi = polygon[i].lat;
    const xj = polygon[j].lng;
    const yj = polygon[j].lat;
    const intersect =
      yi > point.lat !== yj > point.lat &&
      point.lng < ((xj - xi) * (point.lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export interface PriorityInput {
  baseWeight: number;
  supportersCount: number;
  nearbyReportsCount: number;
  ageDaysOverdue: number;
  isSeveritySafetyOrHealth: boolean;
  isVulnerableArea: boolean;
  isSlaBreached: boolean;
}

export function computePriorityScore(input: PriorityInput): {
  score: number;
  band: 'low' | 'medium' | 'high' | 'critical';
} {
  const w = APP_CONFIG.priorityWeights;
  const score =
    input.baseWeight +
    w.supporterLog * Math.log2(1 + Math.max(0, input.supportersCount)) +
    w.nearbyReports * Math.max(0, input.nearbyReportsCount) +
    w.ageDaysOverdue * Math.max(0, input.ageDaysOverdue) +
    (input.isSeveritySafetyOrHealth ? w.severityFlag : 0) +
    (input.isVulnerableArea ? w.vulnerableArea : 0) +
    (input.isSlaBreached ? w.slaBreach : 0);

  const rounded = Math.round(score * 100) / 100;
  let band: 'low' | 'medium' | 'high' | 'critical' = 'low';
  if (rounded >= 70) band = 'critical';
  else if (rounded >= 45) band = 'high';
  else if (rounded >= 25) band = 'medium';

  return { score: rounded, band };
}

// Proof-based closure validation (F13): cannot bypass GPS radius or capture age
export function validateClosureProof(params: {
  complaintLocation: LatLng;
  proofLocation: LatLng;
  capturedAtIso: string;
  nowMs?: number;
  maxDistanceMeters?: number;
  maxAgeMinutes?: number;
}): { valid: boolean; distanceMeters: number; ageMinutes: number; reason?: string } {
  const maxDist = params.maxDistanceMeters ?? APP_CONFIG.proofMaxDistanceMeters;
  const maxAge = params.maxAgeMinutes ?? APP_CONFIG.proofMaxAgeMinutes;
  const now = params.nowMs ?? Date.now();
  const capturedMs = Date.parse(params.capturedAtIso);

  if (Number.isNaN(capturedMs)) {
    return { valid: false, distanceMeters: -1, ageMinutes: -1, reason: 'invalid_timestamp' };
  }

  const ageMinutes = (now - capturedMs) / 60000;
  const distanceMeters = Math.round(haversineMeters(params.complaintLocation, params.proofLocation) * 10) / 10;

  if (ageMinutes < -5 || ageMinutes > maxAge) {
    return { valid: false, distanceMeters, ageMinutes: Math.round(ageMinutes * 10) / 10, reason: 'stale_capture_time' };
  }
  if (distanceMeters > maxDist) {
    return { valid: false, distanceMeters, ageMinutes: Math.round(ageMinutes * 10) / 10, reason: 'outside_geo_radius' };
  }

  return { valid: true, distanceMeters, ageMinutes: Math.round(ageMinutes * 10) / 10 };
}

// Water Crisis Index (F7): normalized 0-100
export interface WciInput {
  complaintsDensityScore: number; // 0-100
  tankerDemandDensityScore: number; // 0-100
  recurrenceScore: number; // 0-100
  rainfallDeficitScore: number; // 0-100
  groundwaterDepletionScore: number; // 0-100
  avgResolutionDelayScore: number; // 0-100
}

export function computeWaterCrisisIndex(input: WciInput): {
  wci: number;
  level: 'safe' | 'watch' | 'high' | 'critical';
} {
  const w = APP_CONFIG.wciWeights;
  const raw =
    w.complaintsDensity * input.complaintsDensityScore +
    w.tankerDemandDensity * input.tankerDemandDensityScore +
    w.recurrence * input.recurrenceScore +
    w.rainfallDeficit * input.rainfallDeficitScore +
    w.groundwaterDepletion * input.groundwaterDepletionScore +
    w.avgResolutionDelay * input.avgResolutionDelayScore;

  const wci = Math.max(0, Math.min(100, Math.round(raw * 10) / 10));
  let level: 'safe' | 'watch' | 'high' | 'critical' = 'safe';
  if (wci >= 80) level = 'critical';
  else if (wci >= 60) level = 'high';
  else if (wci >= 30) level = 'watch';

  return { wci, level };
}

// Text similarity (token + bigram cosine) for duplicate complaint detection & RAG
export function textSimilarity(a: string, b: string): number {
  const tokenize = (s: string) => {
    const words = s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 1);
    const grams: string[] = [...words];
    for (let i = 0; i < words.length - 1; i++) {
      grams.push(`${words[i]}_${words[i + 1]}`);
    }
    return grams;
  };

  const tokensA = tokenize(a);
  const tokensB = tokenize(b);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const freqA = new Map<string, number>();
  const freqB = new Map<string, number>();
  for (const t of tokensA) freqA.set(t, (freqA.get(t) || 0) + 1);
  for (const t of tokensB) freqB.set(t, (freqB.get(t) || 0) + 1);

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [k, v] of freqA) {
    normA += v * v;
    if (freqB.has(k)) dot += v * (freqB.get(k) || 0);
  }
  for (const [, v] of freqB) {
    normB += v * v;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

// Smart Water Tanker Batching Engine (F6)
export interface BatchableOrder {
  id: string;
  orderCode: string;
  wardId: string;
  lat: number;
  lng: number;
  quantityLitres: number;
  urgency: 'normal' | 'urgent' | 'emergency';
  createdAtIso: string;
  address: string;
  citizenName: string;
}

export interface AvailableTanker {
  id: string;
  registrationNo: string;
  capacityLitres: number;
  depotLat: number;
  depotLng: number;
}

export interface PlannedTrip {
  tankerId: string;
  tankerRegistration: string;
  tankerCapacity: number;
  totalLitres: number;
  isBatched: boolean;
  orders: BatchableOrder[];
  routeStops: Array<{
    stopSequence: number;
    orderId: string;
    orderCode: string;
    lat: number;
    lng: number;
    quantityLitres: number;
    etaMinutes: number;
    citizenName: string;
    address: string;
  }>;
  estimatedDistanceKm: number;
}

export interface BatchingResult {
  trips: PlannedTrip[];
  unassignedOrderIds: string[];
  individualTripsBefore: number;
  tripsAfter: number;
  tripsSaved: number;
  litresDelivered: number;
  litresSavedEquivalent: number;
  capacityUtilizationPct: number;
}

function orderRouteNearestNeighborAnd2Opt(depot: LatLng, orders: BatchableOrder[]): {
  ordered: BatchableOrder[];
  totalMeters: number;
} {
  if (orders.length <= 1) {
    const dist = orders.length === 1 ? haversineMeters(depot, orders[0]) : 0;
    return { ordered: [...orders], totalMeters: dist };
  }

  const remaining = [...orders];
  const ordered: BatchableOrder[] = [];
  let curr = depot;
  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineMeters(curr, remaining[i]);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const next = remaining.splice(bestIdx, 1)[0];
    ordered.push(next);
    curr = next;
  }

  const routeDistance = (arr: BatchableOrder[]) => {
    let total = haversineMeters(depot, arr[0]);
    for (let i = 0; i < arr.length - 1; i++) {
      total += haversineMeters(arr[i], arr[i + 1]);
    }
    return total;
  };

  let bestRoute = ordered;
  let bestLen = routeDistance(bestRoute);
  let improved = true;
  while (improved && bestRoute.length >= 3) {
    improved = false;
    for (let i = 0; i < bestRoute.length - 1; i++) {
      for (let j = i + 1; j < bestRoute.length; j++) {
        const candidate = [
          ...bestRoute.slice(0, i),
          ...bestRoute.slice(i, j + 1).reverse(),
          ...bestRoute.slice(j + 1),
        ];
        const len = routeDistance(candidate);
        if (len + 1 < bestLen) {
          bestRoute = candidate;
          bestLen = len;
          improved = true;
        }
      }
    }
  }

  return { ordered: bestRoute, totalMeters: bestLen };
}

export function batchWaterTankerOrders(
  orders: BatchableOrder[],
  tankers: AvailableTanker[],
  radiusMeters = APP_CONFIG.tankerBatchRadiusMeters,
  windowHours = APP_CONFIG.tankerBatchWindowHours,
  adjacentWardMap?: Record<string, string[]>
): BatchingResult {
  if (orders.length === 0 || tankers.length === 0) {
    return {
      trips: [],
      unassignedOrderIds: orders.map((o) => o.id),
      individualTripsBefore: orders.length,
      tripsAfter: 0,
      tripsSaved: 0,
      litresDelivered: 0,
      litresSavedEquivalent: 0,
      capacityUtilizationPct: 0,
    };
  }

  const sortedTankers = [...tankers].sort((a, b) => b.capacityLitres - a.capacityLitres);
  const emergencyOrders = orders.filter((o) => o.urgency === 'emergency');
  const normalOrders = orders.filter((o) => o.urgency !== 'emergency');

  const trips: PlannedTrip[] = [];
  const assignedIds = new Set<string>();
  let tankerCursor = 0;

  const pickTanker = (requiredLitres: number): AvailableTanker | null => {
    // Prefer smallest tanker that fits, otherwise largest available in round-robin
    const candidates = sortedTankers.filter((t) => t.capacityLitres >= requiredLitres);
    if (candidates.length > 0) {
      const t = candidates[candidates.length - 1 - (tankerCursor % candidates.length)];
      tankerCursor++;
      return t;
    }
    return null;
  };

  // 1. Emergency orders dispatch immediately without waiting for batching
  for (const em of emergencyOrders) {
    const tanker = pickTanker(em.quantityLitres);
    if (!tanker) continue;
    const { ordered, totalMeters } = orderRouteNearestNeighborAnd2Opt(
      { lat: tanker.depotLat, lng: tanker.depotLng },
      [em]
    );
    assignedIds.add(em.id);
    trips.push({
      tankerId: tanker.id,
      tankerRegistration: tanker.registrationNo,
      tankerCapacity: tanker.capacityLitres,
      totalLitres: em.quantityLitres,
      isBatched: false,
      orders: ordered,
      routeStops: ordered.map((o, idx) => ({
        stopSequence: idx + 1,
        orderId: o.id,
        orderCode: o.orderCode,
        lat: o.lat,
        lng: o.lng,
        quantityLitres: o.quantityLitres,
        etaMinutes: Math.max(8, Math.round((totalMeters / 1000 / 28) * 60)),
        citizenName: o.citizenName,
        address: o.address,
      })),
      estimatedDistanceKm: Math.round((totalMeters / 1000) * 10) / 10,
    });
  }

  // 2. Greedy spatial + time-window clustering + capacity bin packing for normal/urgent orders
  const remaining = [...normalOrders].sort(
    (a, b) => Date.parse(a.createdAtIso) - Date.parse(b.createdAtIso)
  );
  const windowMs = windowHours * 3600 * 1000;

  while (remaining.length > 0) {
    const seed = remaining.shift()!;
    const maxCap = sortedTankers[0].capacityLitres;
    if (seed.quantityLitres > maxCap) continue;

    const cluster: BatchableOrder[] = [seed];
    let clusterLitres = seed.quantityLitres;
    const seedTime = Date.parse(seed.createdAtIso);

    for (let i = 0; i < remaining.length; ) {
      const cand = remaining[i];
      const dist = haversineMeters(seed, cand);
      const timeDiff = Math.abs(Date.parse(cand.createdAtIso) - seedTime);
      const canFit = clusterLitres + cand.quantityLitres <= maxCap;
      const wardAllowed =
        !adjacentWardMap ||
        cand.wardId === seed.wardId ||
        (adjacentWardMap[seed.wardId] || []).includes(cand.wardId);

      if (dist <= radiusMeters && timeDiff <= windowMs && canFit && wardAllowed) {
        cluster.push(cand);
        clusterLitres += cand.quantityLitres;
        remaining.splice(i, 1);
      } else {
        i++;
      }
    }

    const tanker = pickTanker(clusterLitres);
    if (!tanker) continue;

    const { ordered, totalMeters } = orderRouteNearestNeighborAnd2Opt(
      { lat: tanker.depotLat, lng: tanker.depotLng },
      cluster
    );

    let cumulativeMeters = 0;
    let prevPt: LatLng = { lat: tanker.depotLat, lng: tanker.depotLng };
    const stops = ordered.map((o, idx) => {
      cumulativeMeters += haversineMeters(prevPt, o);
      prevPt = o;
      assignedIds.add(o.id);
      return {
        stopSequence: idx + 1,
        orderId: o.id,
        orderCode: o.orderCode,
        lat: o.lat,
        lng: o.lng,
        quantityLitres: o.quantityLitres,
        etaMinutes: Math.max(10, Math.round((cumulativeMeters / 1000 / 24) * 60) + idx * 7),
        citizenName: o.citizenName,
        address: o.address,
      };
    });

    trips.push({
      tankerId: tanker.id,
      tankerRegistration: tanker.registrationNo,
      tankerCapacity: tanker.capacityLitres,
      totalLitres: clusterLitres,
      isBatched: ordered.length > 1,
      orders: ordered,
      routeStops: stops,
      estimatedDistanceKm: Math.round((totalMeters / 1000) * 10) / 10,
    });
  }

  const unassignedOrderIds = orders.filter((o) => !assignedIds.has(o.id)).map((o) => o.id);
  const litresDelivered = trips.reduce((acc, t) => acc + t.totalLitres, 0);
  const totalCapacityUsed = trips.reduce((acc, t) => acc + t.tankerCapacity, 0);
  const tripsSaved = Math.max(0, assignedIds.size - trips.length);
  // Headline metric: tank capacity preserved / shared litres moved without extra dispatches
  const litresSavedEquivalent = trips
    .filter((t) => t.isBatched)
    .reduce((acc, t) => acc + (t.orders.length - 1) * Math.round(t.totalLitres / t.orders.length), 0);

  return {
    trips,
    unassignedOrderIds,
    individualTripsBefore: assignedIds.size,
    tripsAfter: trips.length,
    tripsSaved,
    litresDelivered,
    litresSavedEquivalent,
    capacityUtilizationPct: totalCapacityUsed > 0 ? Math.round((litresDelivered / totalCapacityUsed) * 100) : 0,
  };
}

export async function optimizeTripWithOsrm(
  depot: LatLng,
  trip: PlannedTrip,
  osrmBaseUrl = process.env.OSRM_URL || ''
): Promise<PlannedTrip & { routingProvider: 'osrm' | 'haversine_2opt' }> {
  const enabled = process.env.OSRM_ENABLED === 'true' || Boolean(osrmBaseUrl.trim());
  if (!enabled || trip.routeStops.length === 0) {
    return { ...trip, routingProvider: 'haversine_2opt' };
  }
  const base = (osrmBaseUrl.trim() || 'https://router.project-osrm.org').replace(/\/+$/, '');
  const coords = [`${depot.lng},${depot.lat}`, ...trip.routeStops.map((s) => `${s.lng},${s.lat}`)].join(';');
  try {
    const resp = await fetch(`${base}/trip/v1/driving/${coords}?source=first&roundtrip=false`, {
      signal: AbortSignal.timeout(3500),
    });
    if (!resp.ok) return { ...trip, routingProvider: 'haversine_2opt' };
    const data = (await resp.json()) as {
      code?: string;
      trips?: Array<{ distance?: number; duration?: number }>;
      waypoints?: Array<{ waypoint_index?: number }>;
    };
    const osrmTrip = data.trips?.[0];
    if (data.code !== 'Ok' || !osrmTrip || !Array.isArray(data.waypoints) || data.waypoints.length !== trip.routeStops.length + 1) {
      return { ...trip, routingProvider: 'haversine_2opt' };
    }
    const stopOrder = data.waypoints.slice(1).map((w, idx) => ({ origIdx: idx, wpOrder: w.waypoint_index ?? idx + 1 }));
    stopOrder.sort((a, b) => a.wpOrder - b.wpOrder);
    const totalMeters = osrmTrip.distance ?? trip.estimatedDistanceKm * 1000;
    const totalDurationMin = Math.max(8, Math.round((osrmTrip.duration ?? (totalMeters / 1000 / 24) * 3600) / 60));
    const reorderedStops = stopOrder.map((entry, idx) => {
      const stop = trip.routeStops[entry.origIdx];
      return {
        ...stop,
        stopSequence: idx + 1,
        etaMinutes: Math.max(5, Math.round(((idx + 1) / stopOrder.length) * totalDurationMin)),
      };
    });
    return {
      ...trip,
      routeStops: reorderedStops,
      estimatedDistanceKm: Math.round((totalMeters / 1000) * 10) / 10,
      routingProvider: 'osrm',
    };
  } catch {
    return { ...trip, routingProvider: 'haversine_2opt' };
  }
}
