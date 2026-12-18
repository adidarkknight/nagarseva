import crypto from 'node:crypto';

export type SupportedLang = 'en' | 'hi' | 'mr' | 'ta' | 'te' | 'bn' | 'gu' | 'pa';

export const SUPPORTED_LANGS: SupportedLang[] = ['en', 'hi', 'mr', 'ta', 'te', 'bn', 'gu', 'pa'];

export const LANG_META: Record<SupportedLang, { name: string; nativeName: string; speechCode: string }> = {
  en: { name: 'English', nativeName: 'English', speechCode: 'en-IN' },
  hi: { name: 'Hindi', nativeName: 'हिन्दी', speechCode: 'hi-IN' },
  mr: { name: 'Marathi', nativeName: 'मराठी', speechCode: 'mr-IN' },
  ta: { name: 'Tamil', nativeName: 'தமிழ்', speechCode: 'ta-IN' },
  te: { name: 'Telugu', nativeName: 'తెలుగు', speechCode: 'te-IN' },
  bn: { name: 'Bengali', nativeName: 'বাংলা', speechCode: 'bn-IN' },
  gu: { name: 'Gujarati', nativeName: 'ગુજરાતી', speechCode: 'gu-IN' },
  pa: { name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', speechCode: 'pa-IN' },
};

const EPHEMERAL_SECRET_KEY = crypto.randomBytes(32).toString('hex');
const EPHEMERAL_KYC_KEY = crypto.randomBytes(32).toString('hex');

const UNSAFE_SECRET_PLACEHOLDERS = new Set([
  'change-me-in-production-use-64-char-random-hex',
  'change-me-32-byte-hex-key-for-aes-256-gcm',
  'secret',
  'dev-secret',
  'test-secret',
]);

export function isProductionEnv(env: NodeJS.ProcessEnv = process.env): boolean {
  return (
    (env.NODE_ENV || '').trim().toLowerCase() === 'production' ||
    (env.ENV || '').trim().toLowerCase() === 'production'
  );
}

export function getAllowedOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const raw = [env.CORS_ORIGIN, env.CLIENT_URL, env.APP_URL]
    .filter(Boolean)
    .join(',');
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((s) => s.trim().replace(/\/+$/, ''))
        .filter(Boolean)
    )
  );
}

function isSecretValid(val: string | undefined): boolean {
  const trimmed = val?.trim();
  if (!trimmed || trimmed.length < 32) return false;
  const lower = trimmed.toLowerCase();
  if (UNSAFE_SECRET_PLACEHOLDERS.has(lower) || lower.startsWith('change-me')) return false;
  return true;
}

export function validateProductionSecrets(env: NodeJS.ProcessEnv = process.env): void {
  if (!isProductionEnv(env)) return;
  if (!isSecretValid(env.SECRET_KEY)) {
    throw new Error('FATAL: Persistent SECRET_KEY (>= 32 chars, non-placeholder) is mandatory in production.');
  }
  if (!isSecretValid(env.KYC_ENCRYPTION_KEY)) {
    throw new Error('FATAL: Persistent KYC_ENCRYPTION_KEY (>= 32 chars, non-placeholder) is mandatory in production.');
  }
}

export function getSecretKey(): string {
  const configured = process.env.SECRET_KEY?.trim();
  if (configured) return configured;
  if (isProductionEnv()) {
    throw new Error('FATAL: SECRET_KEY is required in production.');
  }
  return EPHEMERAL_SECRET_KEY;
}

export function getKycKeyRing(): {
  keyId: string;
  currentKey: string;
  previousKeys: Record<string, string>;
} {
  const configured = process.env.KYC_ENCRYPTION_KEY?.trim();
  if (!configured && isProductionEnv()) {
    throw new Error('FATAL: KYC_ENCRYPTION_KEY is required in production.');
  }
  const currentKey = configured || EPHEMERAL_KYC_KEY;
  const keyId = (process.env.KYC_ENCRYPTION_KEY_ID || 'k1').trim() || 'k1';
  const previousKeys: Record<string, string> = {};
  const rawPrev = process.env.KYC_PREVIOUS_KEYS?.trim();
  if (rawPrev) {
    for (const pair of rawPrev.split(',')) {
      const idx = pair.indexOf('=');
      if (idx > 0) {
        const kid = pair.slice(0, idx).trim();
        const k = pair.slice(idx + 1).trim();
        if (kid && k) previousKeys[kid] = k;
      }
    }
  }
  return { keyId, currentKey, previousKeys };
}

export const APP_CONFIG = {
  appName: process.env.APP_NAME || 'NagarSeva',
  defaultCity: process.env.DEFAULT_CITY || 'Indore',
  defaultCityCode: process.env.DEFAULT_CITY_CODE || 'IND',
  defaultLang: (process.env.DEFAULT_LANG as SupportedLang) || 'en',
  port: Number(process.env.PORT || 3000),
  dbPath: process.env.DATABASE_PATH || './data/nagarseva.db',
  secretKey: process.env.SECRET_KEY || EPHEMERAL_SECRET_KEY,
  kycEncryptionKey: process.env.KYC_ENCRYPTION_KEY || EPHEMERAL_KYC_KEY,
  requireKycToFile: process.env.REQUIRE_KYC_TO_FILE === 'true',

  // Providers (Adapter switches)
  llmProvider: (process.env.LLM_PROVIDER || 'gemini') as 'gemini' | 'mock',
  sttProvider: (process.env.STT_PROVIDER || 'gemini') as 'gemini' | 'mock',
  ttsProvider: (process.env.TTS_PROVIDER || 'gemini') as 'gemini' | 'mock',
  kycProvider: (process.env.KYC_PROVIDER || 'mock') as 'digilocker' | 'manual' | 'mock',
  smsProvider: (process.env.SMS_PROVIDER || 'console') as 'msg91' | 'fast2sms' | 'console',
  telephonyProvider: (process.env.TELEPHONY_PROVIDER || 'mock') as 'exotel' | 'twilio' | 'mock',
  mapsProvider: (process.env.MAPS_PROVIDER || 'osm') as 'osm' | 'mock',

  // Configurable civic thresholds (Section 6)
  proofMaxDistanceMeters: Number(process.env.PROOF_MAX_DISTANCE_METERS || 75),
  proofMaxAgeMinutes: Number(process.env.PROOF_MAX_AGE_MINUTES || 30),
  duplicateSearchRadiusMeters: Number(process.env.DUPLICATE_SEARCH_RADIUS_METERS || 100),
  duplicateLookbackDays: Number(process.env.DUPLICATE_LOOKBACK_DAYS || 30),
  tankerBatchRadiusMeters: Number(process.env.TANKER_BATCH_RADIUS_METERS || 500),
  tankerBatchWindowHours: Number(process.env.TANKER_BATCH_WINDOW_HOURS || 2),
  autoVerifyHours: Number(process.env.AUTO_VERIFY_HOURS || 72),

  // Gamification & Strike policy (F17)
  fakeComplaintPenaltyPoints: Number(process.env.FAKE_COMPLAINT_PENALTY_POINTS || 100),
  strikeWarningThreshold: Number(process.env.STRIKE_WARNING_THRESHOLD || 2),
  strikeSuspendThreshold: Number(process.env.STRIKE_SUSPEND_THRESHOLD || 3),
  strikeDeactivateThreshold: Number(process.env.STRIKE_DEACTIVATE_THRESHOLD || 5),
  restrictDaysOnTwoStrikes: 7,
  suspendDaysOnThreeStrikes: 30,

  // Priority formula weights (F10)
  priorityWeights: {
    supporterLog: 8,
    nearbyReports: 6,
    ageDaysOverdue: 5,
    severityFlag: 15,
    vulnerableArea: 10,
    slaBreach: 20,
  },

  // Water Crisis Index weights (F7)
  wciWeights: {
    complaintsDensity: 0.25,
    tankerDemandDensity: 0.25,
    recurrence: 0.15,
    rainfallDeficit: 0.15,
    groundwaterDepletion: 0.10,
    avgResolutionDelay: 0.10,
  },
};

export function resolveLanguage(params: {
  explicitLang?: string | null;
  userLang?: string | null;
  phoneLang?: string | null;
  acceptLanguage?: string | null;
}): SupportedLang {
  const candidates = [
    params.explicitLang,
    params.userLang,
    params.phoneLang,
    params.acceptLanguage?.split(',')[0]?.split('-')[0],
    APP_CONFIG.defaultLang,
  ];
  for (const c of candidates) {
    if (c && (SUPPORTED_LANGS as string[]).includes(c.toLowerCase())) {
      return c.toLowerCase() as SupportedLang;
    }
  }
  return 'en';
}
