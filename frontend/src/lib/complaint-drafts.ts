import type { CreateComplaintPayload } from "@/lib/api";

export const ACTIVE_DRAFT_STORAGE_KEY = "nagarseva:complaint-active-draft:v1";
export const QUEUED_DRAFTS_STORAGE_KEY = "nagarseva:complaint-outbox:v1";
const IDB_NAME = "nagarseva_complaints";
const IDB_STORE = "drafts";

export interface ComplaintFormDraft {
  categoryCode: string;
  subcategoryCode: string;
  title: string;
  description: string;
  isAnonymous: boolean;
  severityFlag: boolean;
  vulnerableAreaFlag: boolean;
  cityCode: string;
  lat: number | null;
  lng: number | null;
  wardNumber: number | null;
  addressText: string;
  updatedAt: string;
}

export interface QueuedComplaintDraft {
  draftId: string;
  cityCode: string;
  lang: string;
  savedAt: string;
  payload: CreateComplaintPayload;
}

function makeUniqueKey(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

async function idbSet(key: string, value: unknown): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  await new Promise<void>((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).put(value, key);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  if (typeof indexedDB === "undefined") return null;
  return new Promise<T | null>((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(IDB_STORE, "readonly");
        const getReq = tx.objectStore(IDB_STORE).get(key);
        getReq.onsuccess = () => {
          db.close();
          resolve((getReq.result as T | undefined) ?? null);
        };
        getReq.onerror = () => {
          db.close();
          resolve(null);
        };
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveActiveDraft(draft: ComplaintFormDraft): Promise<void> {
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(ACTIVE_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  }
  await idbSet(ACTIVE_DRAFT_STORAGE_KEY, draft);
}

export async function loadActiveDraft(): Promise<ComplaintFormDraft | null> {
  if (typeof localStorage !== "undefined") {
    try {
      const raw = localStorage.getItem(ACTIVE_DRAFT_STORAGE_KEY);
      if (raw) return JSON.parse(raw) as ComplaintFormDraft;
    } catch {
      // fall through to IDB
    }
  }
  return idbGet<ComplaintFormDraft>(ACTIVE_DRAFT_STORAGE_KEY);
}

export async function clearActiveDraft(): Promise<void> {
  if (typeof localStorage !== "undefined") {
    localStorage.removeItem(ACTIVE_DRAFT_STORAGE_KEY);
  }
  await idbSet(ACTIVE_DRAFT_STORAGE_KEY, null);
}

export async function listQueuedComplaints(): Promise<QueuedComplaintDraft[]> {
  if (typeof localStorage !== "undefined") {
    try {
      const raw = localStorage.getItem(QUEUED_DRAFTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) return parsed as QueuedComplaintDraft[];
      }
    } catch {
      // ignore corrupted local JSON and check IDB
    }
  }
  const fromIdb = await idbGet<QueuedComplaintDraft[]>(QUEUED_DRAFTS_STORAGE_KEY);
  return Array.isArray(fromIdb) ? fromIdb : [];
}

async function writeQueuedComplaints(items: QueuedComplaintDraft[]): Promise<void> {
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(QUEUED_DRAFTS_STORAGE_KEY, JSON.stringify(items));
  }
  await idbSet(QUEUED_DRAFTS_STORAGE_KEY, items);
}

export async function enqueueOfflineComplaint(params: {
  payload: CreateComplaintPayload;
  cityCode: string;
  lang: string;
}): Promise<QueuedComplaintDraft> {
  const existing = await listQueuedComplaints();
  const idempotencyKey = params.payload.idempotency_key || makeUniqueKey("offline-comp");
  const entry: QueuedComplaintDraft = {
    draftId: makeUniqueKey("draft"),
    cityCode: params.cityCode,
    lang: params.lang,
    savedAt: new Date().toISOString(),
    payload: {
      ...params.payload,
      idempotency_key: idempotencyKey,
    },
  };
  await writeQueuedComplaints([entry, ...existing]);
  return entry;
}

export async function removeQueuedComplaint(draftId: string): Promise<QueuedComplaintDraft[]> {
  const existing = await listQueuedComplaints();
  const next = existing.filter((item) => item.draftId !== draftId);
  await writeQueuedComplaints(next);
  return next;
}

export async function syncQueuedComplaints(
  submitFn: (payload: CreateComplaintPayload, cityCode: string, lang: string) => Promise<unknown>
): Promise<{ synced: number; failed: number; remaining: QueuedComplaintDraft[] }> {
  const existing = await listQueuedComplaints();
  if (!existing.length) {
    return { synced: 0, failed: 0, remaining: [] };
  }

  let synced = 0;
  let failed = 0;
  const remaining: QueuedComplaintDraft[] = [];

  for (const draft of existing) {
    try {
      await submitFn(draft.payload, draft.cityCode, draft.lang);
      synced += 1;
    } catch {
      failed += 1;
      remaining.push(draft);
    }
  }

  await writeQueuedComplaints(remaining);
  return { synced, failed, remaining };
}

export function buildComplaintPayload(params: {
  title: string;
  description: string;
  categoryCode: string;
  subcategoryCode: string;
  cityCode: string;
  lat: number | null;
  lng: number | null;
  wardNumber: number | null;
  addressText: string;
  isAnonymous: boolean;
  severityFlag: boolean;
  vulnerableAreaFlag: boolean;
  mediaIds: string[];
  hasVoiceNote: boolean;
  voiceFallbackTitle: string;
  voiceFallbackDescription: string;
  lang: string;
  idempotencyKey?: string;
  linkedDuplicateId?: string | null;
}): CreateComplaintPayload {
  const rawTitle = params.title.trim();
  const rawDesc = params.description.trim();

  const effectiveTitle =
    rawTitle.length >= 4
      ? rawTitle
      : params.hasVoiceNote
      ? params.voiceFallbackTitle
      : rawTitle;

  const effectiveDescription =
    rawDesc.length >= 8
      ? rawDesc
      : params.hasVoiceNote
      ? params.voiceFallbackDescription
      : rawDesc;

  return {
    title: effectiveTitle,
    description: effectiveDescription,
    category_code: params.categoryCode,
    subcategory_code: params.subcategoryCode || null,
    city_code: params.cityCode,
    lat: params.lat,
    lng: params.lng,
    ward_number: params.wardNumber,
    address_text: params.addressText.trim() || null,
    is_anonymous: params.isAnonymous,
    severity_flag: params.severityFlag,
    vulnerable_area_flag: params.vulnerableAreaFlag,
    source: params.hasVoiceNote && rawDesc.length < 8 ? "voice" : "web",
    source_lang: params.lang,
    idempotency_key: params.idempotencyKey || makeUniqueKey("web-comp"),
    media_ids: params.mediaIds,
    linked_duplicate_id: params.linkedDuplicateId || null,
  };
}
