export const MAX_COMPLAINT_IMAGES = 5;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_VOICE_SECONDS = 120;
export const MAX_VOICE_BYTES = 10 * 1024 * 1024;

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

export const ALLOWED_AUDIO_MIME_TYPES = new Set([
  "audio/webm",
  "audio/ogg",
  "audio/mpeg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/wav",
  "audio/wave",
]);

export function formatBytesKb(bytes: number): number {
  return Math.max(1, Math.round(bytes / 1024));
}

export function formatDurationMmSs(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function validateImageFile(file: { type: string; size: number }): "mime" | "size" | null {
  const mime = (file.type || "").split(";")[0].trim().toLowerCase();
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mime)) return "mime";
  if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) return "size";
  return null;
}

export function validateVoiceDuration(seconds: number): boolean {
  return seconds >= 0 && seconds <= MAX_VOICE_SECONDS;
}

/**
 * Compress an image client-side using Canvas (`maxDim = 1600`, `quality = 0.82`).
 * Redrawing via Canvas also guarantees EXIF stripping on the browser before upload.
 */
export async function compressImageFile(
  file: File,
  maxDim = 1600,
  quality = 0.82
): Promise<{ file: File; originalBytes: number; compressedBytes: number }> {
  const originalBytes = file.size;
  if (typeof document === "undefined" || typeof createImageBitmap === "undefined") {
    return { file, originalBytes, compressedBytes: originalBytes };
  }

  try {
    const bitmap = await createImageBitmap(file);
    let { width, height } = bitmap;
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return { file, originalBytes, compressedBytes: originalBytes };
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const targetMime = file.type === "image/png" ? "image/png" : "image/jpeg";
    const blob: Blob | null = await new Promise((resolve) =>
      canvas.toBlob(resolve, targetMime, quality)
    );
    if (!blob || blob.size === 0) {
      return { file, originalBytes, compressedBytes: originalBytes };
    }
    const cleanName = file.name.replace(/\.[^.]+$/, "") + (targetMime === "image/png" ? ".png" : ".jpg");
    const compressedFile = new File([blob], cleanName, { type: targetMime });
    return {
      file: compressedFile,
      originalBytes,
      compressedBytes: compressedFile.size,
    };
  } catch {
    return { file, originalBytes, compressedBytes: originalBytes };
  }
}
