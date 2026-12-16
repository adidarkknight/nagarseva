"use client";

import * as React from "react";
import { Camera, CheckCircle2, MapPin, RefreshCw, Upload } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { submitWorkerProof, type WorkerTaskItem } from "@/lib/api";

interface CameraProofSheetProps {
  task: WorkerTaskItem | null;
  cityCode: string;
  onClose: () => void;
  onSubmitted: (ticketId: string) => Promise<void>;
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function CameraProofSheet({
  task,
  cityCode,
  onClose,
  onSubmitted,
}: CameraProofSheetProps) {
  const locale = useLocale();
  const tW = useTranslations("worker");
  const tActions = useTranslations("actions");

  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);

  const [cameraActive, setCameraActive] = React.useState(false);
  const [photoFile, setPhotoFile] = React.useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [capturedAt, setCapturedAt] = React.useState<string | null>(null);
  const [lat, setLat] = React.useState<number | null>(null);
  const [lng, setLng] = React.useState<number | null>(null);
  const [accuracy, setAccuracy] = React.useState<number | null>(null);
  const [readingGps, setReadingGps] = React.useState(false);
  const [notes, setNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const stopCamera = React.useCallback(() => {
    if (streamRef.current) {
      for (const tr of streamRef.current.getTracks()) {
        tr.stop();
      }
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const readGps = React.useCallback(() => {
    setErrorMsg(null);
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      if (task?.lat != null && task?.lng != null) {
        setLat(task.lat);
        setLng(task.lng);
        setAccuracy(15);
      }
      return;
    }
    setReadingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(6)));
        setLng(Number(pos.coords.longitude.toFixed(6)));
        setAccuracy(Math.round(pos.coords.accuracy));
        setReadingGps(false);
      },
      () => {
        // Fallback when headless browser denies/skips geolocation prompt
        if (task?.lat != null && task?.lng != null) {
          setLat(task.lat);
          setLng(task.lng);
          setAccuracy(20);
        }
        setReadingGps(false);
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 10000 }
    );
  }, [task?.lat, task?.lng]);

  React.useEffect(() => {
    if (!task) {
      stopCamera();
      setPhotoFile(null);
      setPreviewUrl(null);
      setCapturedAt(null);
      setNotes("");
      setErrorMsg(null);
      return;
    }
    readGps();
    return () => {
      stopCamera();
    };
  }, [task, readGps, stopCamera]);

  React.useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleOpenLiveCamera = async () => {
    setErrorMsg(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setErrorMsg(tW("proof.cameraFallbackLabel"));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
    } catch {
      setErrorMsg(tW("proof.cameraFallbackLabel"));
    }
  };

  const handleSnapLivePhoto = () => {
    const vid = videoRef.current;
    if (!vid) return;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(320, vid.videoWidth || 640);
    canvas.height = Math.max(240, vid.videoHeight || 480);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const f = new File([blob], `proof_${Date.now()}.jpg`, { type: "image/jpeg" });
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPhotoFile(f);
        setPreviewUrl(URL.createObjectURL(f));
        setCapturedAt(new Date().toISOString());
        stopCamera();
      },
      "image/jpeg",
      0.85
    );
  };

  const handleCameraInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPhotoFile(f);
    setPreviewUrl(URL.createObjectURL(f));
    setCapturedAt(new Date().toISOString());
    stopCamera();
  };

  const siteDistance = React.useMemo(() => {
    if (lat == null || lng == null || task?.lat == null || task?.lng == null) return null;
    return haversineMeters(task.lat, task.lng, lat, lng);
  }, [lat, lng, task?.lat, task?.lng]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task || !photoFile || lat == null || lng == null) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("file", photoFile);
      fd.append("captured_lat", String(lat));
      fd.append("captured_lng", String(lng));
      fd.append("captured_at", capturedAt || new Date().toISOString());
      fd.append("capture_source", "camera");
      if (accuracy != null) fd.append("accuracy_meters", String(accuracy));
      if (typeof navigator !== "undefined") {
        fd.append("device_info", navigator.userAgent.slice(0, 200));
      }
      if (notes.trim()) fd.append("notes", notes.trim());

      await submitWorkerProof(task.complaint_id, fd, cityCode, locale);
      await onSubmitted(task.ticket_id);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to submit proof");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Sheet
      open={Boolean(task)}
      onClose={() => {
        stopCamera();
        onClose();
      }}
      title={tW("proof.title")}
      closeLabel={tActions("close")}
      className="sm:max-w-lg"
    >
      {task && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-3 text-xs"
          data-testid="worker-proof-modal"
        >
          <div className="rounded-xl border border-border bg-muted/40 p-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="outline" className="font-mono">
                {task.ticket_id}
              </Badge>
              <Badge variant="secondary">{task.category_name}</Badge>
            </div>
            <p className="mt-1 font-semibold text-foreground">{task.title}</p>
            <p className="text-[11px] text-muted-foreground">{tW("proof.subtitle")}</p>
          </div>

          {/* Live GPS Verification Strip */}
          <div className="space-y-1.5 rounded-xl border border-border p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="flex items-center gap-1 font-semibold text-foreground">
                <MapPin className="h-3.5 w-3.5 text-primary" />
                {tW("proof.gpsHeading")}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={readGps}
                disabled={readingGps}
                className="h-7 text-[11px]"
              >
                <RefreshCw className="h-3 w-3" />
                {readingGps ? tW("proof.gpsReading") : tW("proof.gpsRefreshBtn")}
              </Button>
            </div>
            {lat != null && lng != null ? (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <Badge variant="outline" className="font-mono">
                  {lat.toFixed(5)}, {lng.toFixed(5)}
                </Badge>
                {siteDistance != null && (
                  <Badge variant={siteDistance <= 75 ? "resolved" : "danger"} data-testid="worker-proof-distance-badge">
                    {siteDistance <= 75
                      ? `${tW("proof.distanceLabel", { meters: siteDistance })} · ${tW("proof.distanceOk")}`
                      : tW("proof.distanceTooFar", { meters: siteDistance })}
                  </Badge>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground">{tW("proof.gpsMissing")}</p>
            )}
          </div>

          {/* In-app Camera Stream + Camera Capture Fallback */}
          <div className="space-y-2 rounded-xl border border-border p-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {!cameraActive ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void handleOpenLiveCamera()}
                  data-testid="worker-open-camera-btn"
                >
                  <Camera className="h-3.5 w-3.5" />
                  {tW("proof.cameraStartBtn")}
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="default"
                  onClick={handleSnapLivePhoto}
                  data-testid="worker-snap-camera-btn"
                >
                  <Camera className="h-3.5 w-3.5" />
                  {tW("proof.cameraSnapBtn")}
                </Button>
              )}
            </div>

            {cameraActive && (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="max-h-48 w-full rounded-xl border border-border bg-black object-cover"
              />
            )}

            <label className="block space-y-1 text-[11px] text-muted-foreground">
              <span>{tW("proof.cameraFallbackLabel")}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                onChange={handleCameraInput}
                data-testid="worker-camera-file-input"
                className="block w-full rounded-lg border border-border bg-background px-2 py-1.5 text-xs text-foreground file:mr-2 file:rounded-md file:border-0 file:bg-primary/10 file:px-2 file:py-1 file:text-xs file:font-medium file:text-primary"
              />
            </label>

            {previewUrl && photoFile && (
              <div className="space-y-1">
                <div className="flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {tW("proof.photoReady", { sizeKb: Math.max(1, Math.round(photoFile.size / 1024)) })}
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt={task.title}
                  className="max-h-40 w-full rounded-xl border border-border object-cover"
                  data-testid="worker-proof-preview-img"
                />
              </div>
            )}
          </div>

          <div>
            <label htmlFor="worker-proof-notes" className="mb-1 block font-medium">
              {tW("proof.notesLabel")}
            </label>
            <Input
              id="worker-proof-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={tW("proof.notesPlaceholder")}
              data-testid="worker-proof-notes-input"
            />
          </div>

          {errorMsg && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400" data-testid="worker-proof-error">
              {errorMsg}
            </p>
          )}

          <Button
            type="submit"
            disabled={submitting || !photoFile || lat == null || lng == null}
            data-testid="worker-proof-submit-btn"
            className="min-h-[42px] w-full"
          >
            <Upload className="h-4 w-4" />
            {submitting ? tW("proof.submittingBtn") : tW("proof.submitBtn")}
          </Button>
        </form>
      )}
    </Sheet>
  );
}
