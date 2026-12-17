import type { DatabaseSync } from 'node:sqlite';
import { encryptPii, maskGenericDocId } from '../crypto';
import { APP_CONFIG, isProductionEnv } from '../config';

const ALLOWED_DOC_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'application/pdf']);
const MAX_KYC_DOC_BYTES = 2 * 1024 * 1024; // 2 MB

export interface KycSubmissionInput {
  userId: string;
  docType: 'aadhaar' | 'pan' | 'dl';
  rawIdNumber: string;
  documentDataUrl?: string;
  verifiedProviderToken?: string;
  verifiedProviderRef?: string;
}

export interface KycProviderResult {
  provider: string;
  maskedId: string;
  last4: string;
  providerRef: string;
  status: 'pending' | 'approved';
  encryptedMeta: string;
  encryptedDocBlob: string | null;
  docMimeType: string | null;
  isMockFallback: boolean;
  fallbackReason?: string;
}

export function hasLiveDigilockerCredentials(): boolean {
  return Boolean(
    process.env.DIGILOCKER_CLIENT_ID?.trim() &&
      process.env.DIGILOCKER_CLIENT_SECRET?.trim()
  );
}

export function resolveKycProvider(mode?: 'digilocker' | 'manual' | 'mock'): {
  requested: 'digilocker' | 'manual' | 'mock';
  effective: 'digilocker_apisetu' | 'digilocker_mock' | 'manual_admin_review';
  isMockFallback: boolean;
  fallbackReason?: string;
} {
  const prod = isProductionEnv();
  const requested = (mode || (process.env.KYC_PROVIDER as 'digilocker' | 'manual' | 'mock') || APP_CONFIG.kycProvider || 'mock') as
    | 'digilocker'
    | 'manual'
    | 'mock';

  if (requested === 'manual') {
    return { requested, effective: 'manual_admin_review', isMockFallback: false };
  }

  if (requested === 'digilocker') {
    if (hasLiveDigilockerCredentials()) {
      return { requested, effective: 'digilocker_apisetu', isMockFallback: false };
    }
    if (prod) {
      // Production NEVER falls back to auto-approving mock KYC
      return {
        requested,
        effective: 'manual_admin_review',
        isMockFallback: false,
        fallbackReason: 'missing_live_credentials_manual_required',
      };
    }
    return {
      requested,
      effective: 'digilocker_mock',
      isMockFallback: true,
      fallbackReason: 'missing_live_credentials',
    };
  }

  // requested === 'mock'
  if (prod) {
    throw new Error('mock_kyc_forbidden_in_production');
  }
  return { requested: 'mock', effective: 'digilocker_mock', isMockFallback: true };
}

export function validateAndEncryptKycDocument(documentDataUrl?: string): {
  encryptedDocBlob: string | null;
  docMimeType: string | null;
} {
  if (!documentDataUrl || !documentDataUrl.trim()) {
    return { encryptedDocBlob: null, docMimeType: null };
  }
  const match = documentDataUrl.trim().match(/^data:([a-zA-Z0-9/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    throw new Error('invalid_kyc_document_format');
  }
  const mime = match[1].toLowerCase();
  if (!ALLOWED_DOC_MIMES.has(mime)) {
    throw new Error('unsupported_kyc_document_mime');
  }
  const b64Clean = match[2].replace(/\s+/g, '');
  const byteLength = Buffer.from(b64Clean, 'base64').byteLength;
  if (byteLength === 0 || byteLength > MAX_KYC_DOC_BYTES) {
    throw new Error('kyc_document_size_exceeded');
  }
  return {
    encryptedDocBlob: encryptPii(`data:${mime};base64,${b64Clean}`),
    docMimeType: mime,
  };
}

export function processKycSubmission(input: KycSubmissionInput, mode?: 'digilocker' | 'manual' | 'mock'): KycProviderResult {
  const resolved = resolveKycProvider(mode);
  // Compliance: NEVER retain raw Aadhaar number — mask immediately before persistence!
  const { masked, last4 } = maskGenericDocId(input.docType, input.rawIdNumber);
  const ref =
    input.verifiedProviderRef ||
    `${resolved.effective === 'manual_admin_review' ? 'MAN' : 'DL'}-${Date.now().toString(36).toUpperCase()}`;

  const { encryptedDocBlob, docMimeType } = validateAndEncryptKycDocument(input.documentDataUrl);

  const encryptedMeta = encryptPii(
    JSON.stringify({
      docType: input.docType,
      last4,
      hasUploadedDoc: Boolean(encryptedDocBlob),
      docMimeType,
      submittedAt: new Date().toISOString(),
    })
  );

  if (resolved.effective === 'manual_admin_review') {
    return {
      provider: 'manual_admin_review',
      maskedId: masked,
      last4,
      providerRef: ref,
      status: 'pending',
      encryptedMeta,
      encryptedDocBlob,
      docMimeType,
      isMockFallback: false,
      ...(resolved.fallbackReason ? { fallbackReason: resolved.fallbackReason } : {}),
    };
  }

  if (resolved.effective === 'digilocker_apisetu') {
    // Live DigiLocker / API Setu MUST NOT auto-approve without a verified provider callback token
    const isVerified = Boolean(input.verifiedProviderToken && input.verifiedProviderRef);
    return {
      provider: 'digilocker_apisetu',
      maskedId: masked,
      last4,
      providerRef: ref,
      status: isVerified ? 'approved' : 'pending',
      encryptedMeta,
      encryptedDocBlob,
      docMimeType,
      isMockFallback: false,
    };
  }

  // Non-production digilocker_mock (blocked in production by resolveKycProvider)
  return {
    provider: 'digilocker_mock',
    maskedId: masked,
    last4,
    providerRef: ref,
    status: 'approved',
    encryptedMeta,
    encryptedDocBlob,
    docMimeType,
    isMockFallback: resolved.isMockFallback,
    ...(resolved.fallbackReason ? { fallbackReason: resolved.fallbackReason } : {}),
  };
}

export function buildDigilockerAuthUrl(state: string, redirectUri: string): { url: string; configured: boolean } {
  if (!hasLiveDigilockerCredentials()) {
    return { url: '', configured: false };
  }
  const baseUrl = process.env.DIGILOCKER_AUTH_URL || 'https://digilocker.meripehchaan.gov.in/public/oauth2/1/authorize';
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: process.env.DIGILOCKER_CLIENT_ID!.trim(),
    redirect_uri: redirectUri,
    state,
  });
  return { url: `${baseUrl}?${params.toString()}`, configured: true };
}

export async function verifyDigilockerCallback(params: {
  code: string;
  redirectUri: string;
}): Promise<{
  verified: boolean;
  providerRef?: string;
  maskedId?: string;
  last4?: string;
  error?: string;
}> {
  if (!hasLiveDigilockerCredentials()) {
    return { verified: false, error: 'digilocker_not_configured' };
  }
  const tokenUrl = process.env.DIGILOCKER_TOKEN_URL || 'https://digilocker.meripehchaan.gov.in/public/oauth2/1/token';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: params.code,
        grant_type: 'authorization_code',
        client_id: process.env.DIGILOCKER_CLIENT_ID!.trim(),
        client_secret: process.env.DIGILOCKER_CLIENT_SECRET!.trim(),
        redirect_uri: params.redirectUri,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      return { verified: false, error: `digilocker_http_${res.status}` };
    }
    const json = (await res.json()) as {
      access_token?: string;
      digilockerid?: string;
      eaadhaar?: string;
      reference_key?: string;
    };
    if (!json.access_token) {
      return { verified: false, error: 'digilocker_missing_access_token' };
    }
    const rawRef = json.reference_key || json.digilockerid || `DL-${Date.now().toString(36).toUpperCase()}`;
    const tail = rawRef.replace(/\W/g, '').slice(-4).padStart(4, '0');
    return {
      verified: true,
      providerRef: rawRef,
      maskedId: `XXXX-XXXX-${tail}`,
      last4: tail,
    };
  } catch (err) {
    return { verified: false, error: err instanceof Error ? err.message : 'digilocker_network_error' };
  } finally {
    clearTimeout(timer);
  }
}

export function computeDocPurgeIso(fromMs = Date.now()): string {
  const days = Math.max(1, Number(process.env.KYC_DOC_RETENTION_DAYS || 30));
  return new Date(fromMs + days * 24 * 3600 * 1000).toISOString();
}

export function purgeExpiredKycDocuments(db: DatabaseSync, nowIsoStr = new Date().toISOString()): number {
  const res = db
    .prepare(
      `UPDATE kyc_records
       SET encrypted_doc_blob = NULL, doc_mime_type = NULL
       WHERE encrypted_doc_blob IS NOT NULL AND doc_purge_at IS NOT NULL AND doc_purge_at <= ?`
    )
    .run(nowIsoStr);
  return Number(res.changes || 0);
}
