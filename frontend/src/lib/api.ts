import { DEFAULT_CITY_CODE } from "@/i18n/config";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";

export type DemoCityCode = "IND" | "BPL" | "MUM" | "DEL";

export interface CitySummary {
  id: string;
  code: DemoCityCode | string;
  name: string;
  civic_body: string;
  state: string;
  default_language: string;
  center_lat: number;
  center_lng: number;
  data_quality: "real" | "synthetic" | string;
  ward_count: number;
  department_count: number;
}

export interface CityResolveResult {
  matched: boolean;
  radius_km: number;
  distance_km: number | null;
  city: CitySummary | null;
  fallback_city: CitySummary;
}

export const FALLBACK_CITIES: CitySummary[] = [
  {
    id: "fallback-ind",
    code: "IND",
    name: "Indore",
    civic_body: "Indore Municipal Corporation (IMC)",
    state: "Madhya Pradesh",
    default_language: "hi",
    center_lat: 22.7196,
    center_lng: 75.8577,
    data_quality: "synthetic",
    ward_count: 9,
    department_count: 11,
  },
  {
    id: "fallback-bpl",
    code: "BPL",
    name: "Bhopal",
    civic_body: "Bhopal Municipal Corporation (BMC)",
    state: "Madhya Pradesh",
    default_language: "hi",
    center_lat: 23.2599,
    center_lng: 77.4126,
    data_quality: "synthetic",
    ward_count: 9,
    department_count: 11,
  },
  {
    id: "fallback-mum",
    code: "MUM",
    name: "Mumbai",
    civic_body: "Brihanmumbai Municipal Corporation (BMC / MCGM)",
    state: "Maharashtra",
    default_language: "mr",
    center_lat: 19.076,
    center_lng: 72.8777,
    data_quality: "synthetic",
    ward_count: 9,
    department_count: 11,
  },
  {
    id: "fallback-del",
    code: "DEL",
    name: "Delhi",
    civic_body: "Municipal Corporation of Delhi (MCD); NDMC and Delhi Jal Board where relevant",
    state: "Delhi (NCT)",
    default_language: "hi",
    center_lat: 28.6139,
    center_lng: 77.209,
    data_quality: "synthetic",
    ward_count: 9,
    department_count: 11,
  },
];

export const VALID_CITY_CODES = new Set(["IND", "BPL", "MUM", "DEL"]);

export function getInitialCityCode(): DemoCityCode {
  if (VALID_CITY_CODES.has(DEFAULT_CITY_CODE)) {
    return DEFAULT_CITY_CODE as DemoCityCode;
  }
  return "IND";
}

export function getFallbackCity(code: string): CitySummary {
  return FALLBACK_CITIES.find((c) => c.code === code) ?? FALLBACK_CITIES[0];
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { cityCode?: string; lang?: string } = {}
): Promise<T> {
  const { cityCode, lang, headers, ...rest } = options;
  const mergedHeaders = new Headers(headers);
  mergedHeaders.set("Accept", "application/json");
  if (cityCode) mergedHeaders.set("X-City", cityCode);
  if (lang) mergedHeaders.set("X-Lang", lang);

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: mergedHeaders,
  });
  if (!res.ok) {
    throw new Error(`API ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function fetchCities(cityCode?: string, lang?: string): Promise<CitySummary[]> {
  try {
    return await apiFetch<CitySummary[]>("/cities", { cityCode, lang });
  } catch {
    return FALLBACK_CITIES;
  }
}

export async function resolveCityByGps(
  lat: number,
  lng: number,
  lang?: string
): Promise<CityResolveResult> {
  return apiFetch<CityResolveResult>(
    `/cities/resolve?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`,
    { lang }
  );
}
