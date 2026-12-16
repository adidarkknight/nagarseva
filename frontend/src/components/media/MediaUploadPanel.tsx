"use client";

import * as React from "react";
import { ImagePlus, ShieldCheck, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { VoiceRecorder } from "@/components/media/VoiceRecorder";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Link } from "@/i18n/routing";
import {
  ApiError,
  type MediaUploadResponse,
  deleteMediaItem,
  uploadMediaFile,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import {
  MAX_COMPLAINT_IMAGES,
  compressImageFile,
  formatBytesKb,
  validateImageFile,
} from "@/lib/media-utils";

export interface UploadedPhotoEntry {
  media: MediaUploadResponse;
  originalBytes: number;
  compressedBytes: number;
}

export function MediaUploadPanel({
  complaintId,
  onMediaChange,
  photos: controlledPhotos,
  onPhotosChange,
  voice: controlledVoice,
  onVoiceChange,
  showVoice = true,
  embedded = false,
}: {
  complaintId?: string;
  onMediaChange?: (mediaIds: string[]) => void;
  photos?: UploadedPhotoEntry[];
  onPhotosChange?: (next: UploadedPhotoEntry[]) => void;
  voice?: MediaUploadResponse | null;
  onVoiceChange?: (next: MediaUploadResponse | null) => void;
  showVoice?: boolean;
  embedded?: boolean;
}) {
  const t = useTranslations("media");
  const tAuth = useTranslations("auth");
  const user = useAuthStore((s) => s.user);

  const [internalPhotos, setInternalPhotos] = React.useState<UploadedPhotoEntry[]>([]);
  const [internalVoice, setInternalVoice] = React.useState<MediaUploadResponse | null>(null);
  const [busyText, setBusyText] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const photos = controlledPhotos ?? internalPhotos;
  const setPhotos = React.useCallback(
    (updater: UploadedPhotoEntry[] | ((prev: UploadedPhotoEntry[]) => UploadedPhotoEntry[])) => {
      if (onPhotosChange) {
        const next = typeof updater === "function" ? updater(controlledPhotos ?? []) : updater;
        onPhotosChange(next);
      } else {
        setInternalPhotos(updater);
      }
    },
    [controlledPhotos, onPhotosChange]
  );

  const voice = controlledVoice !== undefined ? controlledVoice : internalVoice;
  const setVoice = React.useCallback(
    (next: MediaUploadResponse | null) => {
      if (onVoiceChange) {
        onVoiceChange(next);
      } else {
        setInternalVoice(next);
      }
    },
    [onVoiceChange]
  );

  React.useEffect(() => {
    if (!onMediaChange) return;
    const ids = photos.map((p) => p.media.id);
    if (voice) ids.push(voice.id);
    onMediaChange(ids);
  }, [photos, voice, onMediaChange]);

  const handleSelectImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!fileList.length) return;
    setErrorMsg(null);

    if (photos.length + fileList.length > MAX_COMPLAINT_IMAGES) {
      setErrorMsg(t("maxImagesError"));
      return;
    }

    for (const file of fileList) {
      const err = validateImageFile(file);
      if (err === "mime") {
        setErrorMsg(t("invalidImageType"));
        return;
      }
      if (err === "size") {
        setErrorMsg(t("maxImagesError"));
        return;
      }
    }

    setBusyText(t("compressing"));
    try {
      const nextEntries: UploadedPhotoEntry[] = [];
      for (const rawFile of fileList) {
        const { file: compressed, originalBytes, compressedBytes } =
          await compressImageFile(rawFile);
        setBusyText(t("uploading"));
        const uploaded = await uploadMediaFile({
          purpose: "complaint_image",
          file: compressed,
          complaintId,
        });
        nextEntries.push({
          media: uploaded,
          originalBytes,
          compressedBytes,
        });
      }
      setPhotos((prev) => [...prev, ...nextEntries]);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : String(err));
    } finally {
      setBusyText(null);
    }
  };

  const handleRemovePhoto = async (mediaId: string) => {
    setErrorMsg(null);
    setBusyText(t("uploading"));
    try {
      await deleteMediaItem(mediaId);
      setPhotos((prev) => prev.filter((item) => item.media.id !== mediaId));
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : String(err));
    } finally {
      setBusyText(null);
    }
  };

  if (!user) {
    return (
      <Card className="w-full max-w-md" data-testid="media-signin-card">
        <CardHeader>
          <CardTitle className="text-base">{t("title")}</CardTitle>
          <CardDescription>{t("signInRequired")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/auth" className="block">
            <Button className="w-full" data-testid="media-signin-cta">
              {tAuth("signInCta")}
            </Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden">
      {!embedded && (
        <Card className="shrink-0">
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">{t("title")}</CardTitle>
                <CardDescription className="text-xs">{t("subtitle")}</CardDescription>
              </div>
              <Badge variant="outline" data-testid="media-draft-summary">
                {t("draftSavedInfo", {
                  images: photos.length,
                  voices: voice ? 1 : 0,
                })}
              </Badge>
            </div>
          </CardHeader>
        </Card>
      )}

      <div className={embedded ? "space-y-3" : "min-h-0 flex-1 space-y-3 overflow-y-auto pr-0.5"}>
        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-sm">
                {t("imagesTitle", { count: photos.length })}
              </CardTitle>
              <label
                className={
                  photos.length >= MAX_COMPLAINT_IMAGES
                    ? "pointer-events-none opacity-50"
                    : "cursor-pointer"
                }
              >
                <span className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-sm hover:opacity-95">
                  <ImagePlus className="h-3.5 w-3.5" />
                  {t("addPhotosBtn")}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  disabled={photos.length >= MAX_COMPLAINT_IMAGES || Boolean(busyText)}
                  onChange={handleSelectImages}
                  data-testid="media-image-input"
                  className="hidden"
                />
              </label>
            </div>
          </CardHeader>

          <CardContent className="space-y-2.5">
            {busyText && <p className="text-xs text-primary">{busyText}</p>}
            {errorMsg && (
              <p className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300" data-testid="media-error">
                {errorMsg}
              </p>
            )}

            {photos.length > 0 && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {photos.map((entry) => (
                  <div
                    key={entry.media.id}
                    data-testid="media-photo-card"
                    className="flex items-center justify-between gap-2.5 rounded-xl border border-border bg-muted/25 p-2"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {entry.media.public_url && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={entry.media.public_url}
                          alt={entry.media.id}
                          className="h-12 w-12 shrink-0 rounded-lg border border-border object-cover"
                        />
                      )}
                      <div className="min-w-0 space-y-1">
                        <p className="truncate text-xs font-medium">
                          {t("sizeReduced", {
                            before: formatBytesKb(entry.originalBytes),
                            after: formatBytesKb(entry.compressedBytes),
                          })}
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {entry.media.exif_stripped && (
                            <Badge variant="resolved">
                              <ShieldCheck className="mr-1 h-3 w-3" />
                              {t("exifStrippedBadge")}
                            </Badge>
                          )}
                          <Badge variant="outline">{t("publicBucketBadge")}</Badge>
                        </div>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={Boolean(busyText)}
                      onClick={() => handleRemovePhoto(entry.media.id)}
                      aria-label={t("removeMedia")}
                      data-testid={`media-remove-${entry.media.id}`}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {showVoice && (
          <VoiceRecorder complaintId={complaintId} value={voice} onChange={setVoice} />
        )}
      </div>
    </div>
  );
}
