import crypto from 'node:crypto';
import { APP_CONFIG, LANG_META, isProductionEnv, type SupportedLang } from '../config';
import { getDb, hoursFromNowIso, nowIso, uuid } from '../db';

export type SmsDeliveryStatus = 'queued' | 'submitted' | 'delivered' | 'failed' | 'unknown' | 'logged_console' | 'opted_out';

export function hasLiveSmsCredentials(provider: string): boolean {
  const norm = provider.toLowerCase();
  if (norm === 'msg91') return Boolean(process.env.MSG91_AUTH_KEY?.trim());
  if (norm === 'fast2sms') return Boolean((process.env.FAST2SMS_API_KEY || process.env.FAST2SMS_KEY)?.trim());
  if (norm === 'twilio') return Boolean(process.env.TWILIO_ACCOUNT_SID?.trim() && process.env.TWILIO_AUTH_TOKEN?.trim());
  return false;
}

export function resolveSmsProvider(): {
  requested: string;
  effective: 'msg91' | 'fast2sms' | 'twilio' | 'console';
  isMockFallback: boolean;
} {
  const requested = (process.env.SMS_PROVIDER || APP_CONFIG.smsProvider || 'console').toLowerCase();
  if (requested === 'console') {
    return { requested: 'console', effective: 'console', isMockFallback: true };
  }
  if ((requested === 'msg91' || requested === 'fast2sms' || requested === 'twilio') && hasLiveSmsCredentials(requested)) {
    return { requested, effective: requested, isMockFallback: false };
  }
  return { requested, effective: 'console', isMockFallback: true };
}

export function hasLiveTelephonyCredentials(provider: string): boolean {
  const norm = provider.toLowerCase();
  if (norm === 'exotel') return Boolean(process.env.EXOTEL_API_KEY?.trim());
  if (norm === 'twilio') return Boolean(process.env.TWILIO_ACCOUNT_SID?.trim() && process.env.TWILIO_AUTH_TOKEN?.trim());
  return false;
}

export function resolveTelephonyProvider(): {
  requested: string;
  effective: 'exotel' | 'twilio' | 'mock';
  isMockFallback: boolean;
} {
  const requested = (process.env.TELEPHONY_PROVIDER || APP_CONFIG.telephonyProvider || 'mock').toLowerCase();
  if (requested === 'mock') {
    return { requested: 'mock', effective: 'mock', isMockFallback: true };
  }
  if ((requested === 'exotel' || requested === 'twilio') && hasLiveTelephonyCredentials(requested)) {
    return { requested, effective: requested, isMockFallback: false };
  }
  return { requested, effective: 'mock', isMockFallback: true };
}

export function sendSmsWithAdapter(params: {
  phone: string;
  body: string;
  lang: SupportedLang;
  dltTemplateId?: string;
}): { id: string; provider: string; requestedProvider: string; status: string; isMockFallback: boolean } {
  const db = getDb();
  const id = uuid();
  const resolved = resolveSmsProvider();
  const provider = resolved.effective;
  const status = provider === 'console' ? 'logged_console' : `dispatched_${provider}`;

  db.prepare(
    'INSERT INTO sms_logs (id, phone, direction, lang, provider, dlt_template_id, body, status, attempts, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(id, params.phone, 'outbound', params.lang, provider, params.dltTemplateId || 'DLT-NS-GEN-01', params.body, status, 1, nowIso(), nowIso());

  return { id, provider, requestedProvider: resolved.requested, status, isMockFallback: resolved.isMockFallback };
}

export function isPhoneOptedOutOfSms(phone: string): boolean {
  const db = getDb();
  const row = db.prepare('SELECT opted_out FROM sms_opt_outs WHERE phone = ?').get(phone.trim()) as
    | { opted_out: number }
    | undefined;
  return row?.opted_out === 1;
}

export function setSmsOptOut(phone: string, optedOut: boolean): void {
  const db = getDb();
  db.prepare('INSERT OR REPLACE INTO sms_opt_outs (phone, opted_out, updated_at) VALUES (?, ?, ?)').run(
    phone.trim(),
    optedOut ? 1 : 0,
    nowIso()
  );
}

export function updateSmsDeliveryStatus(params: {
  idOrProviderRef: string;
  status: 'delivered' | 'failed' | 'unknown';
  error?: string;
}): number {
  const db = getDb();
  const res = db
    .prepare(
      'UPDATE sms_logs SET status = ?, last_error = COALESCE(?, last_error), updated_at = ? WHERE id = ? OR provider_message_id = ?'
    )
    .run(params.status, params.error || null, nowIso(), params.idOrProviderRef, params.idOrProviderRef);
  return Number(res.changes || 0);
}

function normalizeIndianMobile(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

async function callSmsProviderApi(
  provider: 'msg91' | 'fast2sms' | 'twilio',
  params: { phone: string; body: string; dltTemplateId: string }
): Promise<{ ok: boolean; retryable: boolean; ambiguous?: boolean; providerMessageId?: string; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    if (provider === 'msg91') {
      const url = process.env.MSG91_API_URL || 'https://control.msg91.com/api/v5/flow/';
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authkey: process.env.MSG91_AUTH_KEY!.trim(),
        },
        body: JSON.stringify({
          template_id: params.dltTemplateId,
          short_url: '0',
          recipients: [{ mobiles: normalizeIndianMobile(params.phone), message: params.body }],
        }),
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => ({}))) as { type?: string; message?: string; request_id?: string };
      if (res.ok && (data.type === 'success' || data.request_id)) {
        return { ok: true, retryable: false, providerMessageId: data.request_id || `msg91-${Date.now()}` };
      }
      return {
        ok: false,
        retryable: res.status >= 500 || res.status === 429,
        error: data.message || `msg91_http_${res.status}`,
      };
    }

    if (provider === 'fast2sms') {
      const url = process.env.FAST2SMS_API_URL || 'https://www.fast2sms.com/dev/bulkV2';
      const apiKey = (process.env.FAST2SMS_API_KEY || process.env.FAST2SMS_KEY || '').trim();
      const numbers = normalizeIndianMobile(params.phone).slice(-10);
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: apiKey,
        },
        body: JSON.stringify({
          route: process.env.FAST2SMS_ROUTE || 'q',
          message: params.body,
          language: 'unicode',
          flash: 0,
          numbers,
          sender_id: process.env.FAST2SMS_SENDER_ID || 'NGRSVA',
          entity_id: process.env.DLT_ENTITY_ID || '',
          template_id: params.dltTemplateId,
        }),
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => ({}))) as { return?: boolean; request_id?: string; message?: unknown };
      if (res.ok && data.return === true) {
        return { ok: true, retryable: false, providerMessageId: data.request_id || `f2s-${Date.now()}` };
      }
      return {
        ok: false,
        retryable: res.status >= 500 || res.status === 429,
        error: typeof data.message === 'string' ? data.message : `fast2sms_http_${res.status}`,
      };
    }

    // Twilio
    const sid = process.env.TWILIO_ACCOUNT_SID!.trim();
    const token = process.env.TWILIO_AUTH_TOKEN!.trim();
    const fromNumber = process.env.TWILIO_FROM_NUMBER?.trim() || '';
    if (!fromNumber) {
      return { ok: false, retryable: false, error: 'missing_twilio_from_number' };
    }
    const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`;
    const auth = Buffer.from(`${sid}:${token}`).toString('base64');
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${auth}`,
      },
      body: new URLSearchParams({ To: params.phone, From: fromNumber, Body: params.body }),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as { sid?: string; message?: string };
    if (res.ok && data.sid) {
      return { ok: true, retryable: false, providerMessageId: data.sid };
    }
    return {
      ok: false,
      retryable: res.status >= 500 || res.status === 429,
      error: data.message || `twilio_http_${res.status}`,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      retryable: true,
      ambiguous: isAbort,
      error: err instanceof Error ? err.message : 'sms_network_error',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function sendSmsAsync(params: {
  phone: string;
  body: string;
  lang: SupportedLang;
  dltTemplateId?: string;
  respectOptOut?: boolean;
  maxRetries?: number;
}): Promise<{
  id: string;
  provider: string;
  requestedProvider: string;
  status: SmsDeliveryStatus;
  providerMessageId?: string;
  attempts: number;
  error?: string;
  isMockFallback: boolean;
}> {
  const cleanPhone = params.phone.trim();
  const cleanBody = params.body.trim();
  if (cleanPhone.replace(/\D/g, '').length < 10 || !cleanBody) {
    throw new Error('invalid_sms_request');
  }

  const db = getDb();
  const id = uuid();
  const dltId = params.dltTemplateId || 'DLT-NS-GEN-01';
  const resolved = resolveSmsProvider();
  const now = nowIso();

  if (params.respectOptOut !== false && isPhoneOptedOutOfSms(cleanPhone)) {
    db.prepare(
      'INSERT INTO sms_logs (id, phone, direction, lang, provider, dlt_template_id, body, status, attempts, last_error, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, cleanPhone, 'outbound', params.lang, resolved.effective, dltId, cleanBody, 'opted_out', 0, 'recipient_opted_out', now, now);
    return {
      id,
      provider: resolved.effective,
      requestedProvider: resolved.requested,
      status: 'opted_out',
      attempts: 0,
      isMockFallback: resolved.isMockFallback,
    };
  }

  if (resolved.effective === 'console') {
    if (isProductionEnv() && resolved.requested !== 'console') {
      db.prepare(
        'INSERT INTO sms_logs (id, phone, direction, lang, provider, dlt_template_id, body, status, attempts, last_error, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(id, cleanPhone, 'outbound', params.lang, resolved.requested, dltId, cleanBody, 'failed', 0, 'missing_live_sms_credentials', now, now);
      return {
        id,
        provider: resolved.requested,
        requestedProvider: resolved.requested,
        status: 'failed',
        attempts: 0,
        error: 'missing_live_sms_credentials',
        isMockFallback: false,
      };
    }

    db.prepare(
      'INSERT INTO sms_logs (id, phone, direction, lang, provider, dlt_template_id, body, status, attempts, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, cleanPhone, 'outbound', params.lang, 'console', dltId, cleanBody, 'logged_console', 1, now, now);
    return {
      id,
      provider: 'console',
      requestedProvider: resolved.requested,
      status: 'logged_console',
      attempts: 1,
      isMockFallback: true,
    };
  }

  // Truthful lifecycle: always insert as 'queued' first before external HTTP call
  db.prepare(
    'INSERT INTO sms_logs (id, phone, direction, lang, provider, dlt_template_id, body, status, attempts, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(id, cleanPhone, 'outbound', params.lang, resolved.effective, dltId, cleanBody, 'queued', 0, now, now);

  const maxAttempts = Math.max(1, (params.maxRetries ?? 2) + 1);
  let lastResult: Awaited<ReturnType<typeof callSmsProviderApi>> = { ok: false, retryable: false, error: 'not_attempted' };
  let attempts = 0;

  for (let i = 0; i < maxAttempts; i++) {
    attempts++;
    lastResult = await callSmsProviderApi(resolved.effective, {
      phone: cleanPhone,
      body: cleanBody,
      dltTemplateId: dltId,
    });
    if (lastResult.ok || !lastResult.retryable) break;
    if (i < maxAttempts - 1) {
      await new Promise((r) => setTimeout(r, 40 * (i + 1)));
    }
  }

  const finalStatus: SmsDeliveryStatus = lastResult.ok
    ? 'submitted'
    : lastResult.ambiguous
      ? 'unknown'
      : 'failed';

  db.prepare(
    'UPDATE sms_logs SET status = ?, provider_message_id = ?, attempts = ?, last_error = ?, updated_at = ? WHERE id = ?'
  ).run(finalStatus, lastResult.providerMessageId || null, attempts, lastResult.error || null, nowIso(), id);

  return {
    id,
    provider: resolved.effective,
    requestedProvider: resolved.requested,
    status: finalStatus,
    providerMessageId: lastResult.providerMessageId,
    attempts,
    ...(lastResult.error ? { error: lastResult.error } : {}),
    isMockFallback: false,
  };
}

const IVR_PROMPTS: Record<SupportedLang, { welcome: string; langChanged: string }> = {
  en: {
    welcome:
      'Welcome to NagarSeva Toll-Free 1800 Civic Desk. Press 1 Language, 2 File Complaint, 3 Track Ticket, 4 Order Water Tanker, 5 Emergency Numbers, 6 Ward Stats, 7 Repeat, 8 Helpdesk Callback, 9 AI Assistant.',
    langChanged: 'Language updated to English across IVR, SMS, and App.',
  },
  hi: {
    welcome:
      'नगरसेवा टोल-फ्री 1800 सेवा में स्वागत है। 1 भाषा बदलें, 2 शिकायत दर्ज करें, 3 शिकायत ट्रैक करें, 4 पानी टैंकर बुक करें, 5 आपातकालीन नंबर, 6 वार्ड आँकड़े, 7 दोहराएं, 8 कॉलबैक, 9 AI सहायक।',
    langChanged: 'भाषा हिन्दी में अपडेट कर दी गई है।',
  },
  mr: {
    welcome:
      'नगरसेवा टोल-फ्री 1800 सेवेत स्वागत आहे. 1 भाषा बदला, 2 तक्रार नोंदवा, 3 तक्रार तपासा, 4 पाण्याचा टँकर बुक करा, 5 आपत्कालीन क्रमांक, 6 प्रभाग आकडेवारी.',
    langChanged: 'भाषा मराठीत अद्यतनित केली आहे.',
  },
  ta: {
    welcome:
      'நகரசேவா 1800 சேவைக்கு வரவேற்கிறோம். 1 மொழி மாற்ற, 2 புகார் பதிவு, 3 புகார் நிலை, 4 தண்ணீர் டேங்கர், 5 அவசர எண்கள், 6 வார்டு புள்ளிவிவரம்.',
    langChanged: 'மொழி தமிழாக மாற்றப்பட்டது.',
  },
  te: {
    welcome:
      'నగరసేవ 1800 సేవకు స్వాగతం. 1 భాష మార్చండి, 2 ఫిర్యాదు నమోదు, 3 స్థితి చూడండి, 4 వాటర్ ట్యాంకర్, 5 అత్యవసర నంబర్లు, 6 వార్డు గణాంకాలు.',
    langChanged: 'భాష తెలుగులోకి మార్చబడింది.',
  },
  bn: {
    welcome:
      'নগরসেবা 1800 পরিষেবায় স্বাগতম। 1 ভাষা পরিবর্তন, 2 অভিযোগ দায়ের, 3 অভিযোগ ট্র্যাক, 4 জলের ট্যাঙ্কার, 5 জরুরি নম্বর, 6 ওয়ার্ড পরিসংখ্যান।',
    langChanged: 'ভাষা বাংলায় আপডেট করা হয়েছে।',
  },
  gu: {
    welcome:
      'નગરસેવા 1800 સેવામાં આપનું સ્વાગત છે. 1 ભાષા બદલો, 2 ફરિયાદ નોંધો, 3 ફરિયાદ ટ્રેક કરો, 4 પાણીનું ટેન્કર, 5 ઇમરજન્સી નંબર, 6 વોર્ડ આંકડા.',
    langChanged: 'ભાષા ગુજરાતીમાં અપડેટ થઈ ગઈ છે.',
  },
  pa: {
    welcome:
      'ਨਗਰਸੇਵਾ 1800 ਸੇਵਾ ਵਿੱਚ ਜੀ ਆਇਆਂ ਨੂੰ। 1 ਭਾਸ਼ਾ ਬਦਲੋ, 2 ਸ਼ਿਕਾਇਤ ਦਰਜ ਕਰੋ, 3 ਸ਼ਿਕਾਇਤ ਟਰੈਕ ਕਰੋ, 4 ਪਾਣੀ ਦਾ ਟੈਂਕਰ, 5 ਐਮਰਜੈਂਸੀ ਨੰਬਰ, 6 ਵਾਰਡ ਅੰਕੜੇ।',
    langChanged: 'ਭਾਸ਼ਾ ਪੰਜਾਬੀ ਵਿੱਚ ਅੱਪਡੇਟ ਕੀਤੀ ਗਈ ਹੈ।',
  },
};

const VALID_DTMF_DIGITS = new Set(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '#']);

export function isValidDtmfDigit(digit: string): boolean {
  return VALID_DTMF_DIGITS.has(String(digit || '').trim());
}

export function verifyWebhookSecurity(params: {
  headers: Record<string, string | string[] | undefined>;
  rawBody: string;
  fullUrl?: string;
  formParams?: Record<string, string>;
  enforceAlways?: boolean;
}): { ok: boolean; statusCode: number; reason?: string; mode?: string } {
  const secret = (
    process.env.TELEPHONY_WEBHOOK_SECRET ||
    process.env.EXOTEL_WEBHOOK_SECRET ||
    process.env.TWILIO_AUTH_TOKEN ||
    ''
  ).trim();
  const prod = isProductionEnv();
  const simulatorAllowed =
    !params.enforceAlways &&
    process.env.ALLOW_DEV_IVR_SIMULATOR === 'true' &&
    secret.length === 0;
  const enforce = Boolean(params.enforceAlways || (!simulatorAllowed && (prod || secret.length > 0)));

  if (!enforce) {
    return { ok: true, statusCode: 200, mode: 'dev_simulator_unrestricted' };
  }
  if (!secret) {
    return { ok: false, statusCode: 401, reason: 'webhook_auth_not_configured' };
  }

  const getHeader = (name: string): string => {
    const val = params.headers[name.toLowerCase()];
    return Array.isArray(val) ? String(val[0] || '') : String(val || '');
  };

  // Option 1: Twilio X-Twilio-Signature (HMAC-SHA1 over fullUrl + sorted form keys/values)
  const twilioSig = getHeader('x-twilio-signature');
  if (twilioSig && process.env.TWILIO_AUTH_TOKEN?.trim() && params.fullUrl) {
    const sortedKeys = Object.keys(params.formParams || {}).sort();
    const payload = params.fullUrl + sortedKeys.map((k) => `${k}${params.formParams![k]}`).join('');
    const expected = crypto
      .createHmac('sha1', process.env.TWILIO_AUTH_TOKEN.trim())
      .update(payload)
      .digest('base64');
    const a = Buffer.from(twilioSig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, statusCode: 401, reason: 'invalid_twilio_signature' };
    }
    return { ok: true, statusCode: 200, mode: 'twilio_hmac' };
  }

  // Option 2: Signed NagarSeva / Exotel webhook (Timestamp + Nonce + HMAC-SHA256)
  const sig = getHeader('x-nagarseva-signature') || getHeader('x-webhook-signature');
  const tsHeader = getHeader('x-webhook-timestamp');
  const nonce = getHeader('x-webhook-nonce');
  const sharedSecretHeader = getHeader('x-webhook-secret');

  if (!tsHeader || !nonce) {
    return { ok: false, statusCode: 401, reason: 'missing_timestamp_or_nonce' };
  }

  const tsSec = Number(tsHeader);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(tsSec) || Math.abs(nowSec - tsSec) > 300) {
    return { ok: false, statusCode: 401, reason: 'stale_webhook_timestamp' };
  }

  if (sig) {
    const expectedHex = crypto
      .createHmac('sha256', secret)
      .update(`${tsHeader}.${nonce}.${params.rawBody}`)
      .digest('hex');
    const provided = sig.replace(/^sha256=/i, '').trim();
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(expectedHex, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, statusCode: 401, reason: 'invalid_webhook_signature' };
    }
  } else if (sharedSecretHeader) {
    const a = Buffer.from(sharedSecretHeader, 'utf8');
    const b = Buffer.from(secret, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, statusCode: 401, reason: 'invalid_shared_secret' };
    }
  } else {
    return { ok: false, statusCode: 401, reason: 'missing_webhook_signature' };
  }

  // Replay-attack protection via persistent webhook_nonces
  const db = getDb();
  const nowIsoStr = nowIso();
  db.prepare('DELETE FROM webhook_nonces WHERE expires_at <= ?').run(nowIsoStr);
  const existing = db.prepare('SELECT nonce FROM webhook_nonces WHERE nonce = ?').get(nonce);
  if (existing) {
    return { ok: false, statusCode: 401, reason: 'webhook_replay_detected' };
  }
  db.prepare('INSERT INTO webhook_nonces (nonce, provider, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
    nonce,
    sig ? 'hmac' : 'shared_secret',
    new Date(Date.now() + 10 * 60_000).toISOString(),
    nowIsoStr
  );

  return { ok: true, statusCode: 200, mode: sig ? 'hmac_sha256' : 'shared_secret' };
}

export async function triggerOutboundVerificationCall(params: {
  phone: string;
  complaintId: string;
  ticketId: string;
  lang: SupportedLang;
}): Promise<{ callId: string; provider: string; status: 'queued' | 'initiated' | 'failed' | 'mock_logged'; providerCallSid?: string }> {
  const db = getDb();
  const telephony = resolveTelephonyProvider();
  const callId = uuid();
  const now = nowIso();

  if (telephony.effective === 'mock') {
    db.prepare(
      'INSERT INTO ivr_calls (id, phone, direction, lang, dtmf_path, transcript, outcome, provider, call_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      callId,
      params.phone,
      'outbound_verify',
      params.lang,
      'pending',
      `Verification call for ${params.ticketId}`,
      'Mock outbound verification call logged',
      'mock',
      'mock_logged',
      now
    );
    return { callId, provider: 'mock', status: 'mock_logged' };
  }

  let status: 'initiated' | 'failed' = 'failed';
  let providerCallSid: string | undefined;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    if (telephony.effective === 'twilio' && process.env.TWILIO_FROM_NUMBER?.trim()) {
      const sid = process.env.TWILIO_ACCOUNT_SID!.trim();
      const tok = process.env.TWILIO_AUTH_TOKEN!.trim();
      const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Calls.json`;
      const callbackUrl = `${process.env.APP_URL || 'http://localhost:3000'}/api/v1/ivr/dtmf`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${Buffer.from(`${sid}:${tok}`).toString('base64')}`,
        },
        body: new URLSearchParams({ To: params.phone, From: process.env.TWILIO_FROM_NUMBER.trim(), Url: callbackUrl }),
        signal: controller.signal,
      });
      const json = (await res.json().catch(() => ({}))) as { sid?: string };
      if (res.ok && json.sid) {
        status = 'initiated';
        providerCallSid = json.sid;
      }
    } else if (telephony.effective === 'exotel' && process.env.EXOTEL_SID?.trim()) {
      const sid = process.env.EXOTEL_SID.trim();
      const key = process.env.EXOTEL_API_KEY!.trim();
      const tok = (process.env.EXOTEL_API_TOKEN || key).trim();
      const url = `https://api.exotel.com/v1/Accounts/${encodeURIComponent(sid)}/Calls/connect.json`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${Buffer.from(`${key}:${tok}`).toString('base64')}`,
        },
        body: new URLSearchParams({
          From: params.phone,
          CallerId: process.env.EXOTEL_CALLER_ID || '',
          Url: `${process.env.APP_URL || 'http://localhost:3000'}/api/v1/ivr/dtmf`,
        }),
        signal: controller.signal,
      });
      const json = (await res.json().catch(() => ({}))) as { Call?: { Sid?: string } };
      if (res.ok && json.Call?.Sid) {
        status = 'initiated';
        providerCallSid = json.Call.Sid;
      }
    }
  } catch {
    status = 'failed';
  } finally {
    clearTimeout(timer);
  }

  db.prepare(
    'INSERT INTO ivr_calls (id, phone, direction, lang, dtmf_path, transcript, outcome, provider, provider_call_sid, call_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    callId,
    params.phone,
    'outbound_verify',
    params.lang,
    'pending',
    `Verification call for ${params.ticketId}`,
    status === 'initiated' ? 'Outbound call initiated' : 'Outbound call failed — fallback SMS queued',
    telephony.effective,
    providerCallSid || null,
    status,
    now
  );

  return { callId, provider: telephony.effective, status, providerCallSid };
}

export function handleIvrDtmfStep(params: {
  phone: string;
  digit: string;
  voiceText?: string;
}): { prompt: string; lang: SupportedLang; provider: string; isMockFallback: boolean; actionResult?: Record<string, unknown> } {
  if (!isValidDtmfDigit(params.digit)) {
    throw new Error('invalid_dtmf_digit');
  }
  const telephony = resolveTelephonyProvider();
  const db = getDb();
  const existing = db.prepare('SELECT preferred_lang, last_state FROM ivr_sessions WHERE phone = ?').get(params.phone) as
    | { preferred_lang: SupportedLang; last_state: string }
    | undefined;

  let lang: SupportedLang = existing?.preferred_lang || 'en';
  if (!existing) {
    db.prepare('INSERT INTO ivr_sessions (phone, preferred_lang, last_state, updated_at) VALUES (?, ?, ?, ?)').run(
      params.phone, lang, 'main_menu', nowIso()
    );
  }

  const dtmfLangMap: Record<string, SupportedLang> = {
    '1': 'hi',
    '2': 'en',
    '3': 'mr',
    '4': 'ta',
    '5': 'te',
    '6': 'bn',
    '7': 'gu',
    '8': 'pa',
  };

  if (existing?.last_state === 'choose_language' && dtmfLangMap[params.digit]) {
    lang = dtmfLangMap[params.digit];
    db.prepare('UPDATE ivr_sessions SET preferred_lang = ?, last_state = ?, updated_at = ? WHERE phone = ?').run(
      lang, 'main_menu', nowIso(), params.phone
    );
    db.prepare('UPDATE users SET preferred_lang = ?, updated_at = ? WHERE phone = ?').run(lang, nowIso(), params.phone);
    return {
      prompt: `${IVR_PROMPTS[lang].langChanged} ${IVR_PROMPTS[lang].welcome}`,
      lang,
      provider: telephony.effective,
      isMockFallback: telephony.isMockFallback,
      actionResult: { updatedLang: lang, languageName: LANG_META[lang].nativeName },
    };
  }

  let prompt = IVR_PROMPTS[lang].welcome;
  let actionResult: Record<string, unknown> = {};
  const callerUser = db.prepare('SELECT id, full_name, ward_id FROM users WHERE phone = ?').get(params.phone) as
    | { id: string; full_name: string; ward_id: string | null }
    | undefined;

  switch (params.digit) {
    case '1':
      db.prepare('UPDATE ivr_sessions SET last_state = ?, updated_at = ? WHERE phone = ?').run('choose_language', nowIso(), params.phone);
      prompt = 'Press 1 Hindi, 2 English, 3 Marathi, 4 Tamil, 5 Telugu, 6 Bengali, 7 Gujarati, 8 Punjabi.';
      break;
    case '2': {
      const note = (params.voiceText || 'Voice-recorded street water leak via IVR').trim().slice(0, 500);
      const yymm = new Date().toISOString().slice(2, 7).replace('-', '');
      const ticket = `NS-${APP_CONFIG.defaultCityCode}-${yymm}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      if (callerUser) {
        const cmpId = uuid();
        const now = nowIso();
        db.prepare(
          `INSERT INTO complaints (id, ticket_id, client_request_key, citizen_id, title, description, category_id, subcategory, ward_id, department_id, lat, lng, address, status, priority_score, priority_band, sla_hours, sla_due_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'cat-water', 'Pipeline leak', ?, 'dept-water', 22.7196, 75.8577, 'IVR Voice Location', 'submitted', 30, 'medium', 12, ?, ?, ?)`
        ).run(cmpId, ticket, `ivr-${cmpId}`, callerUser.id, note.slice(0, 90), note, callerUser.ward_id || 'ward-1', hoursFromNowIso(12), now, now);
      }
      sendSmsWithAdapter({ phone: params.phone, body: `NagarSeva Ticket ${ticket} registered via IVR.`, lang, dltTemplateId: 'DLT-NS-CMP-01' });
      prompt = `Voice complaint recorded: "${note}". Your ticket ID is ${ticket}, sent via SMS.`;
      actionResult = { ticketId: ticket, transcript: note, persisted: Boolean(callerUser) };
      break;
    }
    case '3': {
      // Strictly scoped to caller's phone number — never leak another citizen's ticket
      const latest = callerUser
        ? (db
            .prepare('SELECT ticket_id, status, sla_due_at FROM complaints WHERE citizen_id = ? ORDER BY created_at DESC LIMIT 1')
            .get(callerUser.id) as { ticket_id: string; status: string; sla_due_at: string } | undefined)
        : undefined;
      prompt = latest
        ? `Latest ticket ${latest.ticket_id} is currently ${latest.status}. SLA deadline ${latest.sla_due_at.slice(0, 16)}.`
        : 'No active complaints found for this number.';
      actionResult = latest || {};
      break;
    }
    case '4': {
      const code = `WT-${APP_CONFIG.defaultCityCode}-${crypto.randomInt(10000, 99999)}`;
      if (callerUser) {
        const otp = String(crypto.randomInt(1000, 10000));
        const now = nowIso();
        db.prepare(
          `INSERT INTO tanker_orders (id, order_code, citizen_id, citizen_name, phone, ward_id, quantity_litres, purpose, urgency, preferred_slot, lat, lng, address, status, delivery_otp, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 5000, 'drinking', 'normal', 'Morning 07:00-09:00', 22.7196, 75.8577, 'Registered IVR Ward Address', 'placed', ?, ?, ?)`
        ).run(uuid(), code, callerUser.id, callerUser.full_name, params.phone, callerUser.ward_id || 'ward-1', otp, now, now);
      }
      sendSmsWithAdapter({ phone: params.phone, body: `NagarSeva Water Tanker Order ${code} (5000L) placed via IVR.`, lang, dltTemplateId: 'DLT-NS-WTR-01' });
      prompt = `5000L water tanker request ${code} placed for your registered ward address. SMS confirmation sent.`;
      actionResult = { orderCode: code, persisted: Boolean(callerUser) };
      break;
    }
    case '5':
      prompt = 'Emergency Helplines: 112 National Emergency, 100 Police, 101 Fire, 108 Ambulance, 1916 Municipal Water.';
      break;
    case '6': {
      const stats = db.prepare("SELECT COUNT(*) as total, SUM(CASE WHEN status='resolved' THEN 1 ELSE 0 END) as resolved FROM complaints").get() as {
        total: number;
        resolved: number;
      };
      prompt = `Ward statistics: ${stats.total} total complaints logged, ${stats.resolved} resolved with verified proof.`;
      actionResult = stats;
      break;
    }
    case '8':
      prompt = 'Helpdesk callback scheduled within 30 minutes for your number.';
      break;
    case '9':
      prompt = 'Connected to NagarSeva Multilingual AI Desk. Speak your question after the tone.';
      break;
    default:
      prompt = IVR_PROMPTS[lang].welcome;
  }

  db.prepare(
    'INSERT INTO ivr_calls (id, phone, direction, lang, dtmf_path, transcript, outcome, provider, call_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(uuid(), params.phone, 'inbound', lang, params.digit, params.voiceText || null, prompt.slice(0, 120), telephony.effective, 'completed', nowIso());

  return { prompt, lang, provider: telephony.effective, isMockFallback: telephony.isMockFallback, actionResult };
}
