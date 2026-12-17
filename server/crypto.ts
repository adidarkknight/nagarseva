import crypto from 'node:crypto';
import { getKycKeyRing, getSecretKey } from './config';

// Password hashing with scrypt + timingSafeEqual
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

// HMAC-SHA256 JWT tokens
export interface JwtPayload {
  sub: string;
  role: string;
  username: string;
  sid?: string;
  iat: number;
  exp: number;
}

export function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function base64UrlEncode(data: Buffer | string): string {
  return Buffer.from(data)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(str: string): Buffer {
  const pad = 4 - (str.length % 4 || 4);
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(pad === 4 ? 0 : pad);
  return Buffer.from(padded, 'base64');
}

export function signJwt(payload: Omit<JwtPayload, 'iat' | 'exp'>, expiresInSec = 3600): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: JwtPayload = {
    ...payload,
    iat: now,
    exp: now + expiresInSec,
  };
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(JSON.stringify(fullPayload));
  const signature = base64UrlEncode(
    crypto.createHmac('sha256', getSecretKey()).update(`${header}.${body}`).digest()
  );
  return `${header}.${body}.${signature}`;
}

export function verifyJwt(token: string): JwtPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = base64UrlEncode(
      crypto.createHmac('sha256', getSecretKey()).update(`${header}.${body}`).digest()
    );
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(base64UrlDecode(body).toString('utf8')) as JwtPayload;
    if (decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

// Strict compliance: NEVER store full Aadhaar numbers.
// Accepts 12-digit Aadhaar (or formatted), returns ONLY masked last-4 format `XXXX-XXXX-1234` + last4.
export function maskAadhaar(rawId: string): { masked: string; last4: string } {
  const digits = rawId.replace(/\D/g, '');
  if (digits.length < 4) {
    throw new Error('Invalid Aadhaar/ID format: fewer than 4 digits');
  }
  const last4 = digits.slice(-4);
  return {
    masked: `XXXX-XXXX-${last4}`,
    last4,
  };
}

export function maskGenericDocId(docType: 'aadhaar' | 'pan' | 'dl', rawId: string): { masked: string; last4: string } {
  const cleaned = rawId.trim().toUpperCase();
  if (docType === 'aadhaar') {
    return maskAadhaar(cleaned);
  }
  const last4 = cleaned.slice(-4);
  const prefix = 'X'.repeat(Math.max(4, cleaned.length - 4));
  return { masked: `${prefix}${last4}`, last4 };
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) return 'XXXX';
  return `${'X'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}

// AES-256-GCM PII encryption at rest with versioned key IDs & rotation support
function deriveAesKey(rawSecret: string): Buffer {
  return crypto.createHash('sha256').update(rawSecret).digest();
}

export function encryptPii(plaintext: string): string {
  const { keyId, currentKey } = getKycKeyRing();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveAesKey(currentKey), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${keyId}:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptPii(ciphertext: string): string {
  const ring = getKycKeyRing();
  const parts = ciphertext.split(':');
  if (parts.length === 5 && parts[0] === 'v1') {
    const [, kid, ivHex, tagHex, encHex] = parts;
    const secret = kid === ring.keyId ? ring.currentKey : ring.previousKeys[kid];
    if (!secret) throw new Error(`Unknown encryption key id: ${kid}`);
    const decipher = crypto.createDecipheriv('aes-256-gcm', deriveAesKey(secret), Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(encHex, 'hex')), decipher.final()]).toString('utf8');
  }
  const [ivHex, tagHex, encHex] = parts;
  if (!ivHex || !tagHex || !encHex) throw new Error('Invalid encrypted payload');
  const decipher = crypto.createDecipheriv('aes-256-gcm', deriveAesKey(ring.currentKey), Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(encHex, 'hex')), decipher.final()]).toString('utf8');
}

export function rotateEncryptedPii(ciphertext: string): string {
  return encryptPii(decryptPii(ciphertext));
}
