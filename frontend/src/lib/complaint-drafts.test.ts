import { beforeEach, describe, expect, it } from "vitest";

import {
  buildComplaintPayload,
  clearActiveDraft,
  enqueueOfflineComplaint,
  listQueuedComplaints,
  loadActiveDraft,
  saveActiveDraft,
  syncQueuedComplaints,
} from "./complaint-drafts";

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
  };
}

describe("complaint offline drafts and payload builder", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: createMemoryStorage(),
      configurable: true,
    });
  });

  it("saves, loads, and clears the active wizard draft", async () => {
    await saveActiveDraft({
      categoryCode: "water_drainage",
      subcategoryCode: "water_leak",
      title: "Burst water pipe near ward 5",
      description: "Clean drinking water flowing onto road for 3 hours.",
      isAnonymous: false,
      severityFlag: true,
      vulnerableAreaFlag: false,
      cityCode: "IND",
      lat: 22.7196,
      lng: 75.8577,
      wardNumber: 5,
      addressText: "Rajwada Square",
      updatedAt: "2026-12-16T12:00:00Z",
    });

    const loaded = await loadActiveDraft();
    expect(loaded?.categoryCode).toBe("water_drainage");
    expect(loaded?.wardNumber).toBe(5);

    await clearActiveDraft();
    expect(await loadActiveDraft()).toBeNull();
  });

  it("queues offline drafts with idempotency keys and syncs only succeeding items", async () => {
    await enqueueOfflineComplaint({
      cityCode: "IND",
      lang: "hi",
      payload: buildComplaintPayload({
        title: "",
        description: "",
        categoryCode: "water_drainage",
        subcategoryCode: "",
        cityCode: "IND",
        lat: 22.7196,
        lng: 75.8577,
        wardNumber: 5,
        addressText: "Rajwada",
        isAnonymous: true,
        severityFlag: false,
        vulnerableAreaFlag: true,
        mediaIds: ["media-voice-1"],
        hasVoiceNote: true,
        voiceFallbackTitle: "Voice civic complaint",
        voiceFallbackDescription: "Submitted via private voice recording.",
        lang: "hi",
      }),
    });

    await enqueueOfflineComplaint({
      cityCode: "MUM",
      lang: "mr",
      payload: buildComplaintPayload({
        title: "Overflowing garbage bin",
        description: "Bin not cleared near Dadar West.",
        categoryCode: "sanitation_garbage",
        subcategoryCode: "",
        cityCode: "MUM",
        lat: 19.076,
        lng: 72.8777,
        wardNumber: 5,
        addressText: "Dadar West",
        isAnonymous: false,
        severityFlag: false,
        vulnerableAreaFlag: false,
        mediaIds: [],
        hasVoiceNote: false,
        voiceFallbackTitle: "Voice civic complaint",
        voiceFallbackDescription: "Submitted via private voice recording.",
        lang: "mr",
      }),
    });

    const initial = await listQueuedComplaints();
    expect(initial).toHaveLength(2);
    expect(initial[1].payload.source).toBe("voice");
    expect(initial[1].payload.idempotency_key).toMatch(/^web-comp-/);

    const syncRes = await syncQueuedComplaints(async (_payload, city) => {
      if (city === "IND") {
        throw new Error("temporary network error");
      }
      return { ok: true };
    });

    expect(syncRes.synced).toBe(1);
    expect(syncRes.failed).toBe(1);
    expect(syncRes.remaining).toHaveLength(1);
    expect(syncRes.remaining[0].cityCode).toBe("IND");
  });
});
