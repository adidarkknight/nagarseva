import { DEFAULT_CITY_CODE } from "@/i18n/config";
import { type UserMe, useAuthStore } from "@/lib/auth-store";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  "http://localhost:8000/api/v1";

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

export interface WardSummary {
  id: string;
  ward_number: number;
  name: string;
  zone_code: string | null;
  zone_name: string | null;
  center_lat: number;
  center_lng: number;
  data_quality: string;
}

export interface DepartmentSummary {
  id: string;
  code: string;
  name: string;
  is_water_wing: boolean;
}

export interface CityDetailResponse {
  city: CitySummary;
  source: string;
  wards: WardSummary[];
  departments: DepartmentSummary[];
}

export interface CityResolveResult {
  matched: boolean;
  radius_km: number;
  distance_km: number | null;
  city: CitySummary | null;
  fallback_city: CitySummary;
}

export interface AuthTokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  is_new_user: boolean;
  user: UserMe;
}

export interface OtpRequestResponse {
  sent: boolean;
  channel: string;
  expires_in_seconds: number;
  message: string;
  demo_hint: string | null;
}

export interface SessionSummary {
  id: string;
  device_info: string;
  ip_address: string | null;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  is_current: boolean;
}

export interface UsernameAvailableResponse {
  username: string;
  available: boolean;
  reason: string | null;
}

export type KycDocType =
  | "aadhaar"
  | "pan"
  | "driving_licence"
  | "voter_id"
  | "ration_card"
  | "employee_id";

export interface KycRecordSummary {
  id: string;
  provider: string;
  doc_type: string;
  doc_last4: string | null;
  provider_ref: string | null;
  status: string;
  rejection_reason: string | null;
  document_mime: string | null;
  consent_dpdp_at: string | null;
  reviewed_at: string | null;
  purge_after: string | null;
  purged_at: string | null;
  created_at: string;
}

export interface KycStatusResponse {
  account_state: string;
  is_verified: boolean;
  role: string;
  latest_status: string | null;
  retention_days: number;
  records: KycRecordSummary[];
}

export interface KycStartResponse {
  kyc_id: string;
  provider: string;
  provider_ref: string;
  status: string;
  authorization_url: string | null;
  message: string;
}

export interface KycCallbackResponse {
  kyc_id: string;
  status: string;
  approved: boolean;
  account_state: string;
  is_verified: boolean;
  message: string;
}

export interface DpdpExportResponse {
  exported_at: string;
  retention_policy_days: number;
  user: Record<string, unknown>;
  sessions: Array<Record<string, unknown>>;
  kyc_records: KycRecordSummary[];
}

export interface DpdpDeleteResponse {
  deleted: boolean;
  anonymized_username: string;
  purged_kyc_documents: number;
  revoked_sessions: number;
  message: string;
}

export type RejectionReasonCode =
  | "id_blurry"
  | "name_mismatch"
  | "doc_expired"
  | "employee_id_invalid"
  | "incomplete_info"
  | "custom";

export interface AdminKycItem {
  id: string;
  provider: string;
  doc_type: string;
  doc_last4: string | null;
  status: string;
  has_document: boolean;
  document_mime: string | null;
  rejection_reason: string | null;
  created_at: string;
}

export interface AdminUserSummary {
  id: string;
  username: string;
  full_name: string;
  phone_masked: string | null;
  email: string | null;
  role: string;
  account_state: string;
  is_verified: boolean;
  preferred_language: string;
  city_code: string | null;
  ward_number: number | null;
  ward_name: string | null;
  department_name: string | null;
  employee_id: string | null;
  created_at: string;
  latest_kyc: AdminKycItem | null;
}

export interface AdminActionResponse {
  user_id: string;
  account_state: string;
  is_verified: boolean;
  audit_log_id: string;
  notification_id: string;
  notification_lang: string;
  message: string;
}

export interface AppConfigItem {
  key: string;
  city_code: string | null;
  value: Record<string, unknown>;
  description: string;
  updated_at: string;
}

export interface AuditLogItem {
  id: string;
  actor_id: string | null;
  actor_username: string | null;
  city_code: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  details: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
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

let inFlightRefresh: Promise<boolean> | null = null;

async function tryRefreshTokens(): Promise<boolean> {
  if (inFlightRefresh) return inFlightRefresh;
  const { refreshToken, setAuth, clearAuth } = useAuthStore.getState();
  if (!refreshToken) return false;

  inFlightRefresh = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!res.ok) {
        clearAuth();
        return false;
      }
      const data = (await res.json()) as AuthTokenResponse;
      setAuth(data.access_token, data.refresh_token, data.user);
      return true;
    } catch {
      return false;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & {
    cityCode?: string;
    lang?: string;
    skipAuth?: boolean;
    _retried?: boolean;
  } = {}
): Promise<T> {
  const { cityCode, lang, skipAuth, _retried, headers, ...rest } = options;
  const mergedHeaders = new Headers(headers);
  mergedHeaders.set("Accept", "application/json");
  if (rest.body && !(rest.body instanceof FormData) && !mergedHeaders.has("Content-Type")) {
    mergedHeaders.set("Content-Type", "application/json");
  }
  if (cityCode) mergedHeaders.set("X-City", cityCode);
  if (lang) mergedHeaders.set("X-Lang", lang);

  if (!skipAuth) {
    if (!useAuthStore.getState().hydrated && typeof window !== "undefined") {
      useAuthStore.getState().hydrate();
    }
    const token = useAuthStore.getState().accessToken;
    if (token && !mergedHeaders.has("Authorization")) {
      mergedHeaders.set("Authorization", `Bearer ${token}`);
    }
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: mergedHeaders,
  });

  if (res.status === 401 && !skipAuth && !_retried && useAuthStore.getState().refreshToken) {
    const refreshed = await tryRefreshTokens();
    if (refreshed) {
      return apiFetch<T>(path, { ...options, _retried: true });
    }
  }

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { detail?: string };
      if (body?.detail) detail = body.detail;
    } catch {
      // keep fallback detail
    }
    throw new ApiError(res.status, detail);
  }

  return (await res.json()) as T;
}

export async function fetchCities(cityCode?: string, lang?: string): Promise<CitySummary[]> {
  try {
    return await apiFetch<CitySummary[]>("/cities", { cityCode, lang, skipAuth: true });
  } catch {
    return FALLBACK_CITIES;
  }
}

export async function fetchCurrentCityDetail(
  cityCode: string,
  lang?: string
): Promise<CityDetailResponse> {
  return apiFetch<CityDetailResponse>(`/cities/current?city=${encodeURIComponent(cityCode)}`, {
    cityCode,
    lang,
    skipAuth: true,
  });
}

export async function resolveCityByGps(
  lat: number,
  lng: number,
  lang?: string
): Promise<CityResolveResult> {
  return apiFetch<CityResolveResult>(
    `/cities/resolve?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`,
    { lang, skipAuth: true }
  );
}

export async function checkUsernameAvailable(username: string): Promise<UsernameAvailableResponse> {
  return apiFetch<UsernameAvailableResponse>(
    `/users/username-available?username=${encodeURIComponent(username)}`,
    { skipAuth: true }
  );
}

export async function requestOtp(
  target: string,
  channel: "sms" | "email",
  purpose: "login" | "signup",
  cityCode?: string,
  lang?: string
): Promise<OtpRequestResponse> {
  return apiFetch<OtpRequestResponse>("/auth/otp/request", {
    method: "POST",
    body: JSON.stringify({ target, channel, purpose }),
    cityCode,
    lang,
    skipAuth: true,
  });
}

export async function verifyOtp(
  payload: Record<string, unknown>,
  cityCode?: string,
  lang?: string
): Promise<AuthTokenResponse> {
  return apiFetch<AuthTokenResponse>("/auth/otp/verify", {
    method: "POST",
    body: JSON.stringify(payload),
    cityCode,
    lang,
    skipAuth: true,
  });
}

export async function passwordLogin(
  identifier: string,
  password: string,
  cityCode?: string,
  lang?: string
): Promise<AuthTokenResponse> {
  return apiFetch<AuthTokenResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier, password, device_info: "web" }),
    cityCode,
    lang,
    skipAuth: true,
  });
}

export async function fetchMe(): Promise<UserMe> {
  return apiFetch<UserMe>("/users/me");
}

export async function updateUserLanguage(preferredLanguage: string): Promise<UserMe> {
  return apiFetch<UserMe>("/users/language", {
    method: "PATCH",
    body: JSON.stringify({ preferred_language: preferredLanguage }),
  });
}

export async function fetchSessions(): Promise<SessionSummary[]> {
  return apiFetch<SessionSummary[]>("/auth/sessions");
}

export async function revokeSession(sessionId: string): Promise<{ revoked: boolean }> {
  return apiFetch<{ revoked: boolean }>(`/auth/sessions/${encodeURIComponent(sessionId)}`, {
    method: "DELETE",
  });
}

export async function logoutSession(): Promise<void> {
  const { refreshToken } = useAuthStore.getState();
  try {
    await apiFetch<{ logged_out: boolean }>("/auth/logout", {
      method: "POST",
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
  } catch {
    // always clear local auth state even if network call fails
  }
}

export async function fetchKycStatus(): Promise<KycStatusResponse> {
  return apiFetch<KycStatusResponse>("/kyc/status");
}

export async function startKycVerification(payload: {
  doc_type: KycDocType;
  doc_last4: string;
  provider: "mock" | "digilocker" | "manual";
  dpdp_consent: boolean;
}): Promise<KycStartResponse> {
  return apiFetch<KycStartResponse>("/kyc/start", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function completeDigiLockerCallback(payload: {
  state: string;
  code?: string;
  doc_type: KycDocType;
  doc_last4?: string;
}): Promise<KycCallbackResponse> {
  return apiFetch<KycCallbackResponse>("/kyc/digilocker/callback", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function uploadKycDocument(formData: FormData): Promise<KycRecordSummary> {
  return apiFetch<KycRecordSummary>("/kyc/upload", {
    method: "POST",
    body: formData,
  });
}

export async function exportMyData(): Promise<DpdpExportResponse> {
  return apiFetch<DpdpExportResponse>("/users/me/export");
}

export async function deleteMyData(): Promise<DpdpDeleteResponse> {
  return apiFetch<DpdpDeleteResponse>("/users/me/data", {
    method: "DELETE",
  });
}

export async function fetchAdminQueue(params: {
  cityCode?: string;
  role?: string;
  q?: string;
}): Promise<{ total: number; items: AdminUserSummary[] }> {
  const qs = new URLSearchParams();
  if (params.cityCode) qs.set("city_code", params.cityCode);
  if (params.role && params.role !== "all") qs.set("role", params.role);
  if (params.q) qs.set("q", params.q);
  const qStr = qs.toString();
  return apiFetch<{ total: number; items: AdminUserSummary[] }>(
    `/admin/verification-queue${qStr ? `?${qStr}` : ""}`
  );
}

export async function fetchAdminUsers(params: {
  cityCode?: string;
  role?: string;
  accountState?: string;
  q?: string;
  page?: number;
}): Promise<{ total: number; page: number; page_size: number; items: AdminUserSummary[] }> {
  const qs = new URLSearchParams();
  if (params.cityCode) qs.set("city_code", params.cityCode);
  if (params.role && params.role !== "all") qs.set("role", params.role);
  if (params.accountState && params.accountState !== "all") {
    qs.set("account_state", params.accountState);
  }
  if (params.q) qs.set("q", params.q);
  if (params.page) qs.set("page", String(params.page));
  const qStr = qs.toString();
  return apiFetch(`/admin/users${qStr ? `?${qStr}` : ""}`);
}

export async function approveAdminUser(
  userId: string,
  note?: string
): Promise<AdminActionResponse> {
  return apiFetch<AdminActionResponse>(`/admin/users/${encodeURIComponent(userId)}/approve`, {
    method: "POST",
    body: JSON.stringify({ note: note || null }),
  });
}

export async function rejectAdminUser(
  userId: string,
  reasonCode: RejectionReasonCode,
  reasonText?: string
): Promise<AdminActionResponse> {
  return apiFetch<AdminActionResponse>(`/admin/users/${encodeURIComponent(userId)}/reject`, {
    method: "POST",
    body: JSON.stringify({
      reason_code: reasonCode,
      reason_text: reasonText || null,
    }),
  });
}

export async function moderateAdminUser(
  userId: string,
  action: "suspend" | "restore" | "deactivate",
  reason?: string
): Promise<AdminActionResponse> {
  return apiFetch<AdminActionResponse>(`/admin/users/${encodeURIComponent(userId)}/status`, {
    method: "POST",
    body: JSON.stringify({ action, reason: reason || null }),
  });
}

export async function fetchKycDocumentBlob(kycId: string): Promise<{
  blobUrl: string;
  mimeType: string;
}> {
  const token = useAuthStore.getState().accessToken;
  const res = await fetch(`${API_BASE_URL}/admin/kyc/${encodeURIComponent(kycId)}/document`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new ApiError(res.status, "Unable to load KYC document");
  }
  const blob = await res.blob();
  return {
    blobUrl: URL.createObjectURL(blob),
    mimeType: blob.type || "application/octet-stream",
  };
}

export async function fetchAdminConfig(cityCode?: string): Promise<AppConfigItem[]> {
  const qs = cityCode ? `?city_code=${encodeURIComponent(cityCode)}` : "";
  return apiFetch<AppConfigItem[]>(`/admin/config${qs}`);
}

export async function updateAdminConfig(
  key: string,
  payload: { value: Record<string, unknown>; description?: string; city_code?: string }
): Promise<AppConfigItem> {
  return apiFetch<AppConfigItem>(`/admin/config/${encodeURIComponent(key)}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function fetchAdminAuditLogs(cityCode?: string): Promise<{
  total: number;
  items: AuditLogItem[];
}> {
  const qs = cityCode ? `?city_code=${encodeURIComponent(cityCode)}` : "";
  return apiFetch<{ total: number; items: AuditLogItem[] }>(`/admin/audit-logs${qs}`);
}

export interface PublicProfileStats {
  complaints_filed: number;
  complaints_resolved: number;
  supports_given: number;
  verifications_given: number;
}

export interface PublicProfileBadge {
  code: string;
  tier: string;
  progress: number;
  target: number;
}

export interface PublicProfileResponse {
  username: string;
  full_name: string;
  role: string;
  is_verified: boolean;
  city_code: string | null;
  city_name: string | null;
  ward_number: number | null;
  ward_name: string | null;
  department_name: string | null;
  avatar_url: string | null;
  bio: string;
  title_key: string | null;
  title_label: string | null;
  total_points: number;
  current_streak: number;
  badges: PublicProfileBadge[];
  stats: PublicProfileStats;
  joined_at: string;
}

export interface PrivateProfileDetail {
  user: UserMe;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  saved_addresses: Array<{ label: string; address: string; ward_number?: number | null }>;
}

export async function fetchPublicProfile(
  username: string,
  lang?: string
): Promise<PublicProfileResponse> {
  const clean = username.trim().replace(/^@/, "");
  return apiFetch<PublicProfileResponse>(`/users/profile/${encodeURIComponent(clean)}`, {
    skipAuth: true,
    lang,
  });
}

export async function fetchMyPrivateProfile(): Promise<PrivateProfileDetail> {
  return apiFetch<PrivateProfileDetail>("/users/me/profile");
}

export async function updateMyProfile(payload: {
  full_name?: string;
  bio?: string;
  avatar_url?: string | null;
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
}): Promise<PrivateProfileDetail> {
  return apiFetch<PrivateProfileDetail>("/users/me/profile", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export type MediaPurpose = "complaint_image" | "avatar" | "voice_note";

export interface MediaUploadResponse {
  id: string;
  complaint_id: string | null;
  bucket: string;
  purpose: string;
  media_type: string;
  mime_type: string;
  size_bytes: number;
  duration_seconds: number | null;
  exif_stripped: boolean;
  has_exif_gps: boolean;
  public_url: string | null;
  signed_url: string | null;
  signed_url_expires_in: number | null;
  provider: string;
  fallback_used: boolean;
  created_at: string;
}

export interface PresignUploadResponse {
  bucket: string;
  is_public: boolean;
  storage_key: string;
  upload_url: string;
  method: string;
  expires_in: number;
  provider: string;
  fallback_used: boolean;
}

export interface SignedMediaUrlResponse {
  media_id: string;
  bucket: string;
  signed_url: string;
  expires_in: number;
}

export async function presignMediaUpload(payload: {
  purpose: MediaPurpose;
  mime_type: string;
  size_bytes: number;
  duration_seconds?: number;
  complaint_id?: string;
}): Promise<PresignUploadResponse> {
  return apiFetch<PresignUploadResponse>("/media/presign", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function uploadMediaFile(params: {
  purpose: MediaPurpose;
  file: File;
  complaintId?: string;
  durationSeconds?: number;
}): Promise<MediaUploadResponse> {
  const fd = new FormData();
  fd.append("purpose", params.purpose);
  if (params.complaintId) fd.append("complaint_id", params.complaintId);
  if (params.durationSeconds !== undefined) {
    fd.append("duration_seconds", String(params.durationSeconds));
  }
  fd.append("file", params.file);
  return apiFetch<MediaUploadResponse>("/media/upload", {
    method: "POST",
    body: fd,
  });
}

export async function getSignedMediaUrl(mediaId: string): Promise<SignedMediaUrlResponse> {
  return apiFetch<SignedMediaUrlResponse>(`/media/${encodeURIComponent(mediaId)}/signed-url`);
}

export async function deleteMediaItem(mediaId: string): Promise<{ deleted: boolean }> {
  return apiFetch<{ deleted: boolean }>(`/media/${encodeURIComponent(mediaId)}`, {
    method: "DELETE",
  });
}

export interface SubcategoryItem {
  id: string;
  code: string;
  name: string;
  sla_hours_override: number | null;
  severity_flag: boolean;
}

export interface CategoryItem {
  id: string;
  code: string;
  name: string;
  default_department_code: string;
  priority_weight: number;
  sla_hours: number;
  base_points: number;
  subcategories: SubcategoryItem[];
}

export type ComplaintStage =
  | "submitted"
  | "verified"
  | "assigned"
  | "in_progress"
  | "proof_uploaded"
  | "citizen_verification"
  | "resolved"
  | "reopened"
  | "escalated";

export interface ComplaintEventItem {
  id: string;
  stage: string;
  message_key: string;
  localized_message?: string;
  is_internal?: boolean;
  actor_username: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface AssignedWorkerSummary {
  id: string;
  full_name: string;
  username: string | null;
  masked_phone: string | null;
  proxy_call_hint: string | null;
}

export interface ComplaintLinkItem {
  id: string;
  source_complaint_id: string;
  target_complaint_id: string;
  link_type: string;
  similarity_score: number | null;
  distance_meters: number | null;
}

export interface ComplaintMediaItem {
  id: string;
  bucket: string;
  media_type: string;
  public_url: string | null;
  signed_url: string | null;
  mime_type: string;
  size_bytes: number;
  duration_seconds: number | null;
  exif_stripped: boolean;
  is_before: boolean;
  created_at: string;
}

export interface ComplaintSummary {
  id: string;
  ticket_id: string;
  city_code: string;
  city_name: string;
  ward_number: number | null;
  ward_name: string | null;
  department_code: string | null;
  department_name: string | null;
  category_code: string;
  category_name: string;
  subcategory_code: string | null;
  subcategory_name: string | null;
  title: string;
  description: string;
  source: string;
  source_lang: string;
  is_anonymous: boolean;
  reporter_username: string | null;
  reporter_full_name: string | null;
  status: string;
  severity_flag: boolean;
  vulnerable_area_flag: boolean;
  priority_score: number;
  priority_band: string;
  supporter_count: number;
  sla_hours: number;
  sla_due_at: string | null;
  sla_paused_at?: string | null;
  sla_pause_reason?: string | null;
  elapsed_pct?: number;
  breach_risk?: BreachRisk;
  escalation_level?: number;
  delay_reason: string | null;
  verification_requested_at?: string | null;
  unconfirmed_closure?: boolean;
  reopen_count?: number;
  lat: number | null;
  lng: number | null;
  address_text: string | null;
  distance_meters: number | null;
  thumbnail_url: string | null;
  master_complaint_id?: string | null;
  master_ticket_id?: string | null;
  viewer_has_supported?: boolean;
  created_at: string;
  updated_at: string;
}

export type ComplaintSort = "priority" | "most_supported" | "newest" | "oldest_pending";

export interface ComplaintListResponse {
  total: number;
  page: number;
  page_size: number;
  city_code: string;
  items: ComplaintSummary[];
}

export interface ComplaintDetailResponse extends ComplaintSummary {
  assigned_worker?: AssignedWorkerSummary | null;
  events: ComplaintEventItem[];
  media: ComplaintMediaItem[];
  links?: ComplaintLinkItem[];
  escalations?: EscalationItem[];
  proofs?: WorkProofItem[];
  verifications?: VerificationRecordSummary[];
  ratings?: RatingSummary[];
}

export interface UpdateComplaintStatusPayload {
  status: ComplaintStage;
  delay_reason?: string | null;
  note?: string | null;
  is_internal?: boolean;
}

export interface AddComplaintNotePayload {
  note: string;
  is_internal?: boolean;
}

export interface AddComplaintNoteResponse {
  complaint_id: string;
  event: ComplaintEventItem;
}

export interface CreateComplaintPayload {
  title: string;
  description: string;
  category_code: string;
  subcategory_code?: string | null;
  city_code?: string | null;
  lat?: number | null;
  lng?: number | null;
  ward_number?: number | null;
  address_text?: string | null;
  is_anonymous?: boolean;
  severity_flag?: boolean;
  vulnerable_area_flag?: boolean;
  source?: "web" | "voice" | "ivr" | "sms" | "ai";
  source_lang?: string | null;
  idempotency_key?: string | null;
  media_ids?: string[];
  linked_duplicate_id?: string | null;
}

export interface SupportToggleResponse {
  complaint_id: string;
  ticket_id: string;
  supported: boolean;
  supporter_count: number;
  priority_score: number;
  priority_band: string;
  points_awarded: number;
  total_points: number;
  message: string;
}

export interface DuplicateCandidateItem {
  id: string;
  ticket_id: string;
  title: string;
  description: string;
  status: string;
  supporter_count: number;
  priority_band: string;
  ward_number: number | null;
  distance_meters: number | null;
  similarity_score: number;
  created_at: string;
}

export interface NearbyDuplicateQueryPayload {
  title?: string;
  description?: string;
  category_code: string;
  city_code?: string | null;
  lat?: number | null;
  lng?: number | null;
  ward_number?: number | null;
  radius_meters?: number | null;
  similarity_threshold?: number | null;
}

export interface NearbyDuplicatesResponse {
  matches: DuplicateCandidateItem[];
  threshold: number;
  radius_meters: number;
  embedding_provider: string;
}

export interface MergeComplaintPayload {
  target_master_id: string;
  note?: string | null;
}

export interface MergeComplaintResponse {
  source_complaint_id: string;
  source_ticket_id: string;
  master_complaint_id: string;
  master_ticket_id: string;
  master_supporter_count: number;
  master_priority_score: number;
  master_priority_band: string;
  transferred_supporters: number;
  message: string;
}

export interface NominatimSearchResult {
  place_id: string | number;
  display_name: string;
  lat: number;
  lng: number;
}

export async function fetchComplaintCategories(
  cityCode?: string,
  lang?: string
): Promise<CategoryItem[]> {
  return apiFetch<CategoryItem[]>("/complaints/categories", {
    cityCode,
    lang,
    skipAuth: true,
  });
}

export async function createComplaint(
  payload: CreateComplaintPayload,
  cityCode?: string,
  lang?: string
): Promise<ComplaintDetailResponse> {
  return apiFetch<ComplaintDetailResponse>("/complaints", {
    method: "POST",
    body: JSON.stringify(payload),
    cityCode,
    lang,
  });
}

export async function fetchComplaints(
  params: {
    cityCode?: string;
    categoryCode?: string;
    wardNumber?: number | null;
    status?: string;
    priorityBand?: string;
    q?: string;
    mine?: boolean;
    unconfirmedOnly?: boolean;
    dateFrom?: string;
    dateTo?: string;
    lat?: number | null;
    lng?: number | null;
    radiusMeters?: number;
    sort?: ComplaintSort;
    page?: number;
    pageSize?: number;
  },
  lang?: string
): Promise<ComplaintListResponse> {
  const qs = new URLSearchParams();
  if (params.cityCode) qs.set("city_code", params.cityCode);
  if (params.categoryCode) qs.set("category_code", params.categoryCode);
  if (params.wardNumber != null) qs.set("ward_number", String(params.wardNumber));
  if (params.status) qs.set("status", params.status);
  if (params.priorityBand) qs.set("priority_band", params.priorityBand);
  if (params.q?.trim()) qs.set("q", params.q.trim());
  if (params.mine) qs.set("mine", "true");
  if (params.unconfirmedOnly) qs.set("unconfirmed_only", "true");
  if (params.dateFrom) qs.set("date_from", params.dateFrom);
  if (params.dateTo) qs.set("date_to", params.dateTo);
  if (params.lat != null && params.lng != null) {
    qs.set("lat", String(params.lat));
    qs.set("lng", String(params.lng));
    if (params.radiusMeters) qs.set("radius_meters", String(params.radiusMeters));
  }
  if (params.sort) qs.set("sort", params.sort);
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("page_size", String(params.pageSize));
  const query = qs.toString();
  return apiFetch<ComplaintListResponse>(`/complaints${query ? `?${query}` : ""}`, {
    cityCode: params.cityCode,
    lang,
  });
}

export async function recomputeCityPriorities(
  cityCode: string
): Promise<{ updated: number; city_code: string }> {
  return apiFetch<{ updated: number; city_code: string }>(
    `/complaints/recompute-priorities?city_code=${encodeURIComponent(cityCode)}`,
    { method: "POST", cityCode }
  );
}

export async function supportComplaint(
  complaintId: string,
  cityCode?: string,
  lang?: string
): Promise<SupportToggleResponse> {
  return apiFetch<SupportToggleResponse>(`/complaints/${complaintId}/support`, {
    method: "POST",
    cityCode,
    lang,
  });
}

export async function unsupportComplaint(
  complaintId: string,
  cityCode?: string,
  lang?: string
): Promise<SupportToggleResponse> {
  return apiFetch<SupportToggleResponse>(`/complaints/${complaintId}/support`, {
    method: "DELETE",
    cityCode,
    lang,
  });
}

export async function findNearbyDuplicates(
  payload: NearbyDuplicateQueryPayload,
  cityCode?: string,
  lang?: string
): Promise<NearbyDuplicatesResponse> {
  return apiFetch<NearbyDuplicatesResponse>("/complaints/nearby-duplicates", {
    method: "POST",
    body: JSON.stringify(payload),
    cityCode,
    lang,
  });
}

export async function mergeComplaint(
  sourceId: string,
  payload: MergeComplaintPayload,
  cityCode?: string,
  lang?: string
): Promise<MergeComplaintResponse> {
  return apiFetch<MergeComplaintResponse>(`/complaints/${sourceId}/merge`, {
    method: "POST",
    body: JSON.stringify(payload),
    cityCode,
    lang,
  });
}

export async function fetchComplaintDetail(
  complaintId: string,
  cityCode?: string,
  lang?: string
): Promise<ComplaintDetailResponse> {
  return apiFetch<ComplaintDetailResponse>(`/complaints/${encodeURIComponent(complaintId)}`, {
    cityCode,
    lang,
  });
}

export async function trackComplaintByTicket(
  ticketId: string,
  cityCode?: string,
  lang?: string
): Promise<ComplaintDetailResponse> {
  return apiFetch<ComplaintDetailResponse>(
    `/complaints/track/${encodeURIComponent(ticketId)}`,
    { cityCode, lang }
  );
}

export async function updateComplaintStatus(
  complaintId: string,
  payload: UpdateComplaintStatusPayload,
  cityCode?: string,
  lang?: string
): Promise<ComplaintDetailResponse> {
  return apiFetch<ComplaintDetailResponse>(`/complaints/${complaintId}/status`, {
    method: "PATCH",
    body: JSON.stringify(payload),
    cityCode,
    lang,
  });
}

export async function addComplaintNote(
  complaintId: string,
  payload: AddComplaintNotePayload,
  cityCode?: string,
  lang?: string
): Promise<AddComplaintNoteResponse> {
  return apiFetch<AddComplaintNoteResponse>(`/complaints/${complaintId}/notes`, {
    method: "POST",
    body: JSON.stringify(payload),
    cityCode,
    lang,
  });
}

export function getTicketWebSocketUrl(ticketOrId: string): string {
  const normalized = API_BASE_URL.replace(/\/+$/, "");
  const wsProto = normalized.replace(/^http/, "ws");
  return `${wsProto}/ws/ticket/${encodeURIComponent(ticketOrId)}`;
}

// ---------------------------------------------------------------------------
// T-017: Assignment, Routing, Officer Queue, Teams & Worker Tasks
// ---------------------------------------------------------------------------

export interface WorkerRosterItem {
  user_id: string;
  username: string;
  full_name: string;
  masked_phone?: string | null;
  department_code?: string | null;
  department_name?: string | null;
  ward_number?: number | null;
  ward_name?: string | null;
  zone_code?: string | null;
  skills: string[];
  is_available: boolean;
  max_active_tasks: number;
  active_task_count: number;
  solved_count: number;
  avg_rating: number;
  team_codes: string[];
}

export interface AssignmentCandidateItem {
  worker: WorkerRosterItem;
  suitability_score: number;
  department_match: boolean;
  ward_match: boolean;
  zone_match: boolean;
  skill_match: boolean;
  distance_km?: number | null;
  team_id?: string | null;
  team_name?: string | null;
}

export interface AssignmentRecordSummary {
  id: string;
  complaint_id: string;
  ticket_id: string;
  worker_user_id?: string | null;
  worker_username?: string | null;
  worker_full_name?: string | null;
  team_id?: string | null;
  team_name?: string | null;
  assignment_mode: string;
  is_active: boolean;
  note?: string | null;
  assigned_at: string;
}

export interface ManualAssignPayload {
  complaint_id: string;
  worker_user_id: string;
  team_id?: string | null;
  note?: string | null;
}

export interface AssignComplaintResponse {
  assignment: AssignmentRecordSummary;
  complaint_status: ComplaintStage;
  priority_score: number;
  priority_band: string;
  message: string;
}

export interface OfficerQueueItem {
  complaint_id: string;
  ticket_id: string;
  title: string;
  category_code: string;
  category_name: string;
  department_code?: string | null;
  department_name?: string | null;
  ward_number?: number | null;
  ward_name?: string | null;
  status: ComplaintStage;
  priority_score: number;
  priority_band: string;
  supporter_count: number;
  sla_hours?: number | null;
  sla_due_at?: string | null;
  assigned_worker_id?: string | null;
  assigned_worker_username?: string | null;
  assigned_worker_name?: string | null;
  team_name?: string | null;
  created_at: string;
}

export interface OfficerQueueResponse {
  city_code: string;
  total: number;
  unassigned_count: number;
  items: OfficerQueueItem[];
}

export interface TeamMemberSummary {
  id: string;
  worker_user_id: string;
  username: string;
  full_name: string;
  role_in_team: string;
  is_available: boolean;
  active_task_count: number;
}

export interface TeamSummary {
  id: string;
  city_code: string;
  code: string;
  name: string;
  department_code?: string | null;
  department_name?: string | null;
  zone_code?: string | null;
  zone_name?: string | null;
  is_active: boolean;
  members: TeamMemberSummary[];
}

export interface CreateTeamPayload {
  code: string;
  name: string;
  department_code?: string | null;
  zone_code?: string | null;
  lead_worker_id?: string | null;
  member_worker_ids?: string[];
}

export interface AddTeamMemberPayload {
  worker_user_id: string;
  role_in_team?: "lead" | "member";
}

export interface WorkerTaskItem {
  complaint_id: string;
  ticket_id: string;
  title: string;
  category_name: string;
  ward_number?: number | null;
  ward_name?: string | null;
  address_text?: string | null;
  lat?: number | null;
  lng?: number | null;
  status: ComplaintStage;
  priority_score: number;
  priority_band: string;
  sla_hours: number;
  sla_due_at?: string | null;
  sla_seconds_remaining?: number | null;
  delay_reason?: string | null;
  team_name?: string | null;
  assigned_at?: string | null;
}

export interface WorkerTasksResponse {
  worker_user_id: string;
  username: string;
  full_name: string;
  is_available: boolean;
  active_count: number;
  resolved_count: number;
  tasks: WorkerTaskItem[];
}

export interface WorkerAvailabilityPayload {
  is_available: boolean;
}

export async function fetchOfficerQueue(
  params: { unassigned_only?: boolean; status_filter?: string; department_code?: string } = {},
  cityCode?: string,
  lang?: string
): Promise<OfficerQueueResponse> {
  const sp = new URLSearchParams();
  if (params.unassigned_only) sp.set("unassigned_only", "true");
  if (params.status_filter) sp.set("status_filter", params.status_filter);
  if (params.department_code) sp.set("department_code", params.department_code);
  const qs = sp.toString();
  return apiFetch<OfficerQueueResponse>(`/officers/queue${qs ? `?${qs}` : ""}`, {
    cityCode,
    lang,
  });
}

export async function fetchCityTeams(cityCode?: string, lang?: string): Promise<TeamSummary[]> {
  return apiFetch<TeamSummary[]>("/officers/teams", { cityCode, lang });
}

export async function createCityTeam(
  payload: CreateTeamPayload,
  cityCode?: string,
  lang?: string
): Promise<TeamSummary> {
  return apiFetch<TeamSummary>("/officers/teams", {
    method: "POST",
    body: JSON.stringify(payload),
    cityCode,
    lang,
  });
}

export async function addTeamMember(
  teamId: string,
  payload: AddTeamMemberPayload,
  cityCode?: string,
  lang?: string
): Promise<TeamSummary> {
  return apiFetch<TeamSummary>(`/officers/teams/${teamId}/members`, {
    method: "POST",
    body: JSON.stringify(payload),
    cityCode,
    lang,
  });
}

export async function fetchCityWorkers(
  cityCode?: string,
  lang?: string
): Promise<WorkerRosterItem[]> {
  return apiFetch<WorkerRosterItem[]>("/workers", { cityCode, lang });
}

export async function fetchAssignmentCandidates(
  complaintId: string,
  cityCode?: string,
  lang?: string
): Promise<AssignmentCandidateItem[]> {
  return apiFetch<AssignmentCandidateItem[]>(`/assignments/candidates/${complaintId}`, {
    cityCode,
    lang,
  });
}

export async function autoAssignComplaint(
  complaintId: string,
  cityCode?: string,
  lang?: string
): Promise<AssignComplaintResponse> {
  return apiFetch<AssignComplaintResponse>(`/assignments/auto/${complaintId}`, {
    method: "POST",
    cityCode,
    lang,
  });
}

export async function manualAssignComplaint(
  payload: ManualAssignPayload,
  cityCode?: string,
  lang?: string
): Promise<AssignComplaintResponse> {
  return apiFetch<AssignComplaintResponse>("/assignments", {
    method: "POST",
    body: JSON.stringify(payload),
    cityCode,
    lang,
  });
}

export async function fetchWorkerTasks(
  includeClosed = false,
  cityCode?: string,
  lang?: string
): Promise<WorkerTasksResponse> {
  const qs = includeClosed ? "?include_closed=true" : "";
  return apiFetch<WorkerTasksResponse>(`/workers/tasks${qs}`, { cityCode, lang });
}

export async function updateWorkerAvailability(
  payload: WorkerAvailabilityPayload,
  cityCode?: string,
  lang?: string
): Promise<{ user_id: string; is_available: boolean }> {
  return apiFetch<{ user_id: string; is_available: boolean }>("/workers/me/availability", {
    method: "PATCH",
    body: JSON.stringify(payload),
    cityCode,
    lang,
  });
}

// ---------------------------------------------------------------------------
// T-018: SLA Engine, Pause/Resume & Escalation Ladder
// ---------------------------------------------------------------------------

export type BreachRisk =
  | "resolved"
  | "paused"
  | "on_track"
  | "reminder"
  | "at_risk"
  | "breached"
  | "severe";

export interface EscalationItem {
  id: string;
  complaint_id: string;
  ticket_id: string;
  level: number;
  target_role: string;
  escalated_to_username?: string | null;
  escalated_to_name?: string | null;
  triggered_by: string;
  reason: string;
  created_at: string;
}

export interface SlaStatusResponse {
  complaint_id: string;
  ticket_id: string;
  status: string;
  sla_hours: number;
  sla_due_at?: string | null;
  sla_paused_at?: string | null;
  sla_pause_reason?: string | null;
  delay_reason?: string | null;
  elapsed_pct: number;
  breach_risk: BreachRisk;
  escalation_level: number;
}

export interface SlaAtRiskComplaintItem {
  complaint_id: string;
  ticket_id: string;
  title: string;
  status: string;
  priority_score: number;
  priority_band: string;
  sla_hours: number;
  sla_due_at?: string | null;
  sla_paused_at?: string | null;
  sla_pause_reason?: string | null;
  delay_reason?: string | null;
  elapsed_pct: number;
  breach_risk: BreachRisk;
  escalation_level: number;
  assigned_worker_username?: string | null;
  assigned_worker_name?: string | null;
}

export interface SlaOverviewResponse {
  city_code: string;
  total_open: number;
  on_track_count: number;
  at_risk_count: number;
  breached_count: number;
  paused_count: number;
  items: SlaAtRiskComplaintItem[];
  recent_escalations: EscalationItem[];
}

export interface SlaSweepResponse {
  checked_count: number;
  reminders_sent: number;
  escalations_triggered: number;
  triggered_items: EscalationItem[];
}

export async function fetchSlaOverview(
  cityCode?: string,
  lang?: string
): Promise<SlaOverviewResponse> {
  return apiFetch<SlaOverviewResponse>("/sla/overview", { cityCode, lang });
}

export async function pauseComplaintSla(
  complaintId: string,
  reason: string,
  cityCode?: string,
  lang?: string
): Promise<SlaStatusResponse> {
  return apiFetch<SlaStatusResponse>(`/sla/pause/${complaintId}`, {
    method: "POST",
    body: JSON.stringify({ reason }),
    cityCode,
    lang,
  });
}

export async function resumeComplaintSla(
  complaintId: string,
  note?: string,
  cityCode?: string,
  lang?: string
): Promise<SlaStatusResponse> {
  return apiFetch<SlaStatusResponse>(`/sla/resume/${complaintId}`, {
    method: "POST",
    body: JSON.stringify({ note: note || null }),
    cityCode,
    lang,
  });
}

export async function triggerSlaSweep(
  cityCode?: string,
  lang?: string
): Promise<SlaSweepResponse> {
  return apiFetch<SlaSweepResponse>("/sla/sweep", {
    method: "POST",
    cityCode,
    lang,
  });
}

// ---------------------------------------------------------------------------
// T-019: Worker Camera Proof Upload
// ---------------------------------------------------------------------------

export interface WorkProofItem {
  id: string;
  complaint_id: string;
  media_id?: string | null;
  worker_user_id?: string | null;
  worker_username?: string | null;
  worker_full_name?: string | null;
  photo_url: string;
  captured_lat: number;
  captured_lng: number;
  accuracy_meters?: number | null;
  distance_meters: number;
  captured_at: string;
  capture_source: string;
  device_info?: string | null;
  notes?: string | null;
  vision_advisory_status: string;
  vision_advisory_note?: string | null;
  created_at: string;
}

export interface SubmitProofResponse {
  proof: WorkProofItem;
  complaint_status: ComplaintStage;
  priority_score: number;
  priority_band: string;
  message: string;
}

export async function submitWorkerProof(
  complaintId: string,
  formData: FormData,
  cityCode?: string,
  lang?: string
): Promise<SubmitProofResponse> {
  return apiFetch<SubmitProofResponse>(`/workers/tasks/${complaintId}/proof`, {
    method: "POST",
    body: formData,
    cityCode,
    lang,
  });
}

// ---------------------------------------------------------------------------
// T-020: Citizen Verification, Reopen & Post-Resolution Ratings
// ---------------------------------------------------------------------------

export interface VerificationRecordSummary {
  id: string;
  complaint_id: string;
  decision: string;
  is_reporter: boolean;
  comment?: string | null;
  routed_to_username?: string | null;
  routed_to_name?: string | null;
  created_at: string;
}

export interface VerifyComplaintPayload {
  decision: "confirmed" | "reopened";
  reason?: string | null;
  comment?: string | null;
}

export interface VerifyComplaintResponse {
  complaint_id: string;
  ticket_id: string;
  complaint_status: ComplaintStage;
  sla_hours: number;
  sla_due_at?: string | null;
  reopen_count: number;
  points_awarded: number;
  total_points: number;
  verification: VerificationRecordSummary;
  message: string;
}

export interface RatingSummary {
  id: string;
  complaint_id: string;
  citizen_username?: string | null;
  stars: number;
  tags: string[];
  comment?: string | null;
  created_at: string;
}

export interface CreateRatingPayload {
  stars: number;
  tags?: string[];
  comment?: string | null;
}

export interface CreateRatingResponse {
  rating: RatingSummary;
  worker_avg_rating: number;
  worker_rating_count: number;
  message: string;
}

export interface AutoResolveSweepResponse {
  checked_count: number;
  auto_resolved_count: number;
  ticket_ids: string[];
}

export async function verifyComplaintClosure(
  complaintId: string,
  payload: VerifyComplaintPayload,
  cityCode?: string,
  lang?: string
): Promise<VerifyComplaintResponse> {
  return apiFetch<VerifyComplaintResponse>(`/complaints/${complaintId}/verify`, {
    method: "POST",
    body: JSON.stringify(payload),
    cityCode,
    lang,
  });
}

export async function submitComplaintRating(
  complaintId: string,
  payload: CreateRatingPayload,
  cityCode?: string,
  lang?: string
): Promise<CreateRatingResponse> {
  return apiFetch<CreateRatingResponse>(`/complaints/${complaintId}/rating`, {
    method: "POST",
    body: JSON.stringify(payload),
    cityCode,
    lang,
  });
}

export async function triggerAutoResolveSweep(
  cityCode?: string,
  lang?: string
): Promise<AutoResolveSweepResponse> {
  return apiFetch<AutoResolveSweepResponse>("/sla/auto-resolve-sweep", {
    method: "POST",
    cityCode,
    lang,
  });
}

export async function searchNominatimPlaces(
  query: string,
  cityName?: string
): Promise<NominatimSearchResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const fullQuery = cityName ? `${q}, ${cityName}, India` : `${q}, India`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(fullQuery)}`;
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return [];
    const raw = (await res.json()) as Array<{
      place_id: string | number;
      display_name: string;
      lat: string;
      lon: string;
    }>;
    return raw
      .map((item) => ({
        place_id: item.place_id,
        display_name: item.display_name,
        lat: Number.parseFloat(item.lat),
        lng: Number.parseFloat(item.lon),
      }))
      .filter((item) => Number.isFinite(item.lat) && Number.isFinite(item.lng));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
