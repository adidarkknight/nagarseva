import type { SupportedLang } from '../i18n';

export type UserRole = 'citizen' | 'worker' | 'dept_officer' | 'admin' | 'super_admin';

export interface SavedAddress {
  id: string;
  label: string;
  address: string;
  lat: number;
  lng: number;
  landmark?: string;
  ward_id?: string;
}

export interface User {
  id: string;
  username: string;
  full_name: string;
  phone: string;
  email?: string | null;
  role: UserRole;
  account_state: 'pending_verification' | 'approved' | 'rejected' | 'suspended' | 'deactivated';
  preferred_lang: SupportedLang;
  ward_id: string | null;
  department_id: string | null;
  employee_id?: string | null;
  bio?: string;
  saved_addresses_json?: string;
  strikes_count: number;
  restricted_until?: string | null;
}

export interface Category {
  id: string;
  code: string;
  name_key: string;
  name_en: string;
  department_id: string;
  subcategories_json: string;
  base_priority_weight: number;
  default_sla_hours: number;
  base_points: number;
  is_safety_or_health: number;
}

export interface Ward {
  id: string;
  code: string;
  name: string;
  city: string;
  state: string;
  zone_name: string;
  population: number;
  is_vulnerable: number;
  center_lat: number;
  center_lng: number;
  polygon_json: string;
}

export interface Complaint {
  id: string;
  ticket_id: string;
  citizen_id: string;
  title: string;
  description: string;
  category_id: string;
  category_name?: string;
  category_key?: string;
  subcategory: string;
  ward_id: string;
  ward_name?: string;
  department_id: string;
  lat: number;
  lng: number;
  address: string;
  is_anonymous: number;
  status:
    | 'submitted'
    | 'verified'
    | 'assigned'
    | 'in_progress'
    | 'proof_uploaded'
    | 'citizen_verification'
    | 'resolved'
    | 'reopened'
    | 'escalated'
    | 'merged'
    | 'fake_rejected';
  supporters_count: number;
  priority_score: number;
  priority_band: 'low' | 'medium' | 'high' | 'critical';
  sla_hours: number;
  sla_due_at: string;
  sla_paused: number;
  sla_pause_reason?: string | null;
  delay_reason?: string | null;
  escalation_level: number;
  assigned_worker_id?: string | null;
  worker_name?: string | null;
  worker_phone?: string | null;
  citizen_display_name?: string;
  citizen_username?: string;
  userSupported?: boolean;
  created_at: string;
  resolved_at?: string | null;
}

export interface TankerOrder {
  id: string;
  order_code: string;
  citizen_id: string;
  citizen_name: string;
  phone: string;
  ward_id: string;
  ward_name?: string;
  quantity_litres: number;
  purpose: string;
  urgency: 'normal' | 'urgent' | 'emergency';
  preferred_slot: string;
  lat: number;
  lng: number;
  address: string;
  landmark?: string;
  status: 'placed' | 'accepted' | 'scheduled' | 'dispatched' | 'arriving' | 'delivered' | 'confirmed_by_citizen';
  trip_id?: string | null;
  trip_code?: string | null;
  tanker_reg?: string | null;
  driver_name?: string | null;
  tanker_lat?: number | null;
  tanker_lng?: number | null;
  stop_sequence?: number | null;
  eta_minutes?: number | null;
  delivery_otp: string;
  delivery_qr_token?: string;
  batched_neighbors_count: number;
  payment_mode: string;
  amount_inr: number;
  created_at: string;
}

export interface CrisisZone extends Ward {
  wci: number;
  level: 'safe' | 'watch' | 'high' | 'critical';
  complaints_30d: number;
  tanker_demand_30d: number;
  rainfall_deficit_pct: number;
  groundwater_depth_m: number;
  trend: 'up' | 'down' | 'stable';
  top_issue: string;
  soil_fertility_index?: number;
  soil_status?: string;
  moisture_pct?: number;
  groundwater_stage?: string;
  rainfall_anomaly_pct?: number;
  agri_source?: string;
  agri_measured_at?: string;
}

export interface WeatherAqiData {
  city: string;
  temperatureC: number;
  feelsLikeC: number;
  humidityPct: number;
  rainChancePct: number;
  windKph: number;
  aqi: number;
  aqiCategory: 'good' | 'moderate' | 'poor' | 'severe';
  pm25: number;
  alerts: string[];
  forecast: Array<{ day: string; maxC: number; minC: number; rainPct: number }>;
  source: string;
}

export interface OfflineComplaintDraft {
  id: string;
  title: string;
  description: string;
  categoryId: string;
  subcategory: string;
  lat: number;
  lng: number;
  address: string;
  isAnonymous: boolean;
  savedAt: string;
}

export interface AuthInfo {
  authLevel: number;
  levelName: string;
  permissions: string[];
}

export interface SessionItem {
  id: string;
  device_label: string;
  ip_address: string | null;
  expires_at: string;
  created_at: string;
  isCurrent: boolean;
}

export interface AppConfigEntry {
  key: string;
  value: string;
  updated_at: string;
}
