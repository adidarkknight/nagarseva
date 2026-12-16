import { describe, expect, it } from "vitest";

import {
  MAX_COMPLAINT_IMAGES,
  MAX_VOICE_SECONDS,
  formatBytesKb,
  formatDurationMmSs,
  validateImageFile,
  validateVoiceDuration,
} from "./media-utils";

describe("media-utils validation helpers", () => {
  it("enforces image limits and allowed MIME types", () => {
    expect(MAX_COMPLAINT_IMAGES).toBe(5);
    expect(validateImageFile({ type: "image/jpeg", size: 1024 })).toBeNull();
    expect(validateImageFile({ type: "image/png", size: 2048 })).toBeNull();
    expect(validateImageFile({ type: "image/webp", size: 4096 })).toBeNull();
    expect(validateImageFile({ type: "application/pdf", size: 1024 })).toBe("mime");
    expect(validateImageFile({ type: "image/jpeg", size: 6 * 1024 * 1024 })).toBe("size");
  });

  it("enforces 2-minute voice limit and formatting", () => {
    expect(MAX_VOICE_SECONDS).toBe(120);
    expect(validateVoiceDuration(0)).toBe(true);
    expect(validateVoiceDuration(120)).toBe(true);
    expect(validateVoiceDuration(121)).toBe(false);
    expect(formatDurationMmSs(75)).toBe("01:15");
    expect(formatBytesKb(5120)).toBe(5);
  });
});
