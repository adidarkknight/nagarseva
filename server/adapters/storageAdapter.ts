import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { isProductionEnv } from '../config';

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const ALLOWED_AUDIO_MIMES = new Set(['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav']);
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_VOICE_BYTES = 5 * 1024 * 1024;
export const MAX_COMPLAINT_IMAGES = 5;
export const MAX_VOICE_DURATION_SEC = 120;

export type StorageProviderMode = 'local' | 's3' | 'r2' | 'supabase';

export function resolveStorageProvider(): { requested: StorageProviderMode; effective: 'local' | 's3_compatible'; isFallback: boolean } {
  const requested = ((process.env.STORAGE_PROVIDER || 'local').toLowerCase() as StorageProviderMode);
  const hasS3 = Boolean(process.env.S3_BUCKET?.trim() && process.env.S3_ACCESS_KEY?.trim() && process.env.S3_SECRET_KEY?.trim());
  if (requested !== 'local' && hasS3) {
    return { requested, effective: 's3_compatible', isFallback: false };
  }
  return { requested, effective: 'local', isFallback: requested !== 'local' };
}

export function validateComplaintImages(images: unknown[]): string[] {
  if (!Array.isArray(images)) return [];
  if (images.length > MAX_COMPLAINT_IMAGES) {
    throw new Error('too_many_images_max_5');
  }
  const validated: string[] = [];
  for (const raw of images) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const trimmed = raw.trim();
    if (trimmed.startsWith('/src/assets/') && !isProductionEnv()) {
      validated.push(trimmed);
      continue;
    }
    const match = trimmed.match(/^data:([a-zA-Z0-9/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/);
    if (!match) {
      throw new Error('invalid_image_format');
    }
    const mime = match[1].toLowerCase();
    if (!ALLOWED_IMAGE_MIMES.has(mime)) {
      throw new Error('unsupported_image_mime');
    }
    const bytes = Buffer.from(match[2].replace(/\s+/g, ''), 'base64').byteLength;
    if (bytes === 0 || bytes > MAX_IMAGE_BYTES) {
      throw new Error('image_size_exceeded');
    }
    validated.push(trimmed);
  }
  return validated;
}

export function validateVoiceNote(voiceNoteDataUrl?: string, durationSec?: number): void {
  if (typeof durationSec === 'number' && durationSec > MAX_VOICE_DURATION_SEC) {
    throw new Error('voice_note_exceeds_120_seconds');
  }
  if (!voiceNoteDataUrl || !voiceNoteDataUrl.trim()) return;
  const match = voiceNoteDataUrl.trim().match(/^data:([a-zA-Z0-9/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    throw new Error('invalid_voice_format');
  }
  const mime = match[1].toLowerCase().split(';')[0];
  if (!ALLOWED_AUDIO_MIMES.has(mime)) {
    throw new Error('unsupported_voice_mime');
  }
  const bytes = Buffer.from(match[2].replace(/\s+/g, ''), 'base64').byteLength;
  if (bytes === 0 || bytes > MAX_VOICE_BYTES) {
    throw new Error('voice_size_exceeded');
  }
}

export function persistMediaObject(params: {
  complaintId: string;
  mediaType: 'image' | 'voice';
  dataUrl: string;
}): { storedRef: string; provider: string } {
  const resolved = resolveStorageProvider();
  if (resolved.effective === 'local' && params.dataUrl.startsWith('data:')) {
    const match = params.dataUrl.match(/^data:([a-zA-Z0-9/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/);
    if (match) {
      const ext = match[1].split('/')[1]?.replace('jpeg', 'jpg') || 'bin';
      const dir = path.resolve(process.cwd(), 'data', 'media', params.complaintId);
      fs.mkdirSync(dir, { recursive: true });
      const fileName = `${params.mediaType}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
      fs.writeFileSync(path.join(dir, fileName), Buffer.from(match[2].replace(/\s+/g, ''), 'base64'));
    }
  }
  return { storedRef: params.dataUrl, provider: resolved.effective };
}

export function createPresignedUploadTarget(params: {
  filename: string;
  mimeType: string;
  ownerId: string;
}): { mode: 'local' | 's3_compatible'; uploadUrl: string; objectKey: string; expiresInSec: number } {
  const safeName = params.filename.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'upload.bin';
  const objectKey = `uploads/${params.ownerId}/${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${safeName}`;
  const resolved = resolveStorageProvider();
  if (resolved.effective === 's3_compatible') {
    const endpoint = (process.env.S3_ENDPOINT || 'https://s3.amazonaws.com').replace(/\/+$/, '');
    const bucket = process.env.S3_BUCKET || 'nagarseva-media';
    const sig = crypto
      .createHmac('sha256', process.env.S3_SECRET_KEY || 'dev')
      .update(`${bucket}/${objectKey}:${params.mimeType}`)
      .digest('hex')
      .slice(0, 24);
    return {
      mode: 's3_compatible',
      uploadUrl: `${endpoint}/${bucket}/${objectKey}?X-Amz-Signature=${sig}&X-Amz-Expires=300`,
      objectKey,
      expiresInSec: 300,
    };
  }
  return {
    mode: 'local',
    uploadUrl: '/api/v1/complaints',
    objectKey,
    expiresInSec: 300,
  };
}
