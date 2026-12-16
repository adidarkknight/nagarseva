"use client";

import * as React from "react";
import { Mic, Square, Trash2, Upload } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { type MediaUploadResponse, ApiError, deleteMediaItem, uploadMediaFile } from "@/lib/api";
import {
  MAX_VOICE_SECONDS,
  formatDurationMmSs,
  validateVoiceDuration,
} from "@/lib/media-utils";

export function VoiceRecorder({
  complaintId,
  value,
  onChange,
}: {
  complaintId?: string;
  value: MediaUploadResponse | null;
  onChange: (media: MediaUploadResponse | null) => void;
}) {
  const t = useTranslations("media");

  const [recording, setRecording] = React.useState(false);
  const [elapsed, setElapsed] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = React.useState<string | null>(null);

  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const chunksRef = React.useRef<Blob[]>([]);
  const timerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const elapsedRef = React.useRef(0);

  const cleanupRecording = React.useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
  }, []);

  React.useEffect(() => cleanupRecording, [cleanupRecording]);

  const uploadBlob = async (blob: Blob, filename: string, durationSec: number) => {
    if (!validateVoiceDuration(durationSec)) {
      setErrorMsg(t("voiceTooLong"));
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const file = new File([blob], filename, { type: blob.type || "audio/webm" });
      const res = await uploadMediaFile({
        purpose: "voice_note",
        file,
        complaintId,
        durationSeconds: Math.max(1, durationSec),
      });
      onChange(res);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : String(err));
    } finally {
      setBusy(false);
    }
  };

  const stopRecording = React.useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    setRecording(false);
  }, []);

  const startRecording = async () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setErrorMsg(t("voiceMicDenied"));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      elapsedRef.current = 0;
      setElapsed(0);

      const rec = new MediaRecorder(stream);
      recorderRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        const finalSec = Math.min(MAX_VOICE_SECONDS, Math.max(1, elapsedRef.current));
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" });
        cleanupRecording();
        if (blob.size > 0) {
          await uploadBlob(blob, "voice-note.webm", finalSec);
        }
      };

      rec.start();
      setRecording(true);
      timerRef.current = setInterval(() => {
        elapsedRef.current += 1;
        setElapsed(elapsedRef.current);
        if (elapsedRef.current >= MAX_VOICE_SECONDS) {
          setNoticeMsg(t("voiceMaxReached"));
          stopRecording();
        }
      }, 1000);
    } catch {
      cleanupRecording();
      setErrorMsg(t("voiceMicDenied"));
    }
  };

  const handleFileFallback = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    setErrorMsg(null);
    setNoticeMsg(null);
    await uploadBlob(picked, picked.name, 10);
  };

  const handleRemove = async () => {
    if (!value) return;
    setBusy(true);
    try {
      await deleteMediaItem(value.id);
      onChange(null);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold">{t("voiceTitle")}</span>
        {value && (
          <Badge variant="secondary" data-testid="voice-bucket-badge">
            {t("privateSignedBadge")}
          </Badge>
        )}
      </div>

      {!value ? (
        <div className="flex flex-wrap items-center gap-2">
          {!recording ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={startRecording}
              data-testid="voice-record-btn"
            >
              <Mic className="h-3.5 w-3.5" />
              {t("startRecordBtn")}
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={stopRecording}
              data-testid="voice-stop-btn"
            >
              <Square className="h-3.5 w-3.5" />
              {t("stopRecordBtn")}
            </Button>
          )}

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-input bg-background px-3 py-2 text-xs font-medium hover:bg-muted">
            <Upload className="h-3.5 w-3.5" />
            <span>{t("uploadAudioBtn")}</span>
            <input
              type="file"
              accept="audio/webm,audio/ogg,audio/mpeg,audio/mp4,audio/wav"
              onChange={handleFileFallback}
              data-testid="voice-file-input"
              className="hidden"
            />
          </label>
        </div>
      ) : (
        <div className="space-y-2">
          {value.signed_url && (
            <audio
              controls
              src={value.signed_url}
              data-testid="voice-audio-player"
              className="h-9 w-full"
            />
          )}
          <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span>
              {formatDurationMmSs(value.duration_seconds ?? 0)} · {value.bucket}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={handleRemove}
              data-testid="voice-remove-btn"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t("removeMedia")}
            </Button>
          </div>
        </div>
      )}

      {recording && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-primary" data-testid="voice-timer">
            {t("recordingStatus", { elapsed: formatDurationMmSs(elapsed) })}
          </p>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary transition-all"
              style={{ width: `${Math.min(100, (elapsed / MAX_VOICE_SECONDS) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {busy && <p className="text-xs text-muted-foreground">{t("uploading")}</p>}
      {noticeMsg && <p className="text-xs text-amber-700 dark:text-amber-300">{noticeMsg}</p>}
      {errorMsg && (
        <p className="text-xs text-red-700 dark:text-red-300" data-testid="voice-error">
          {errorMsg}
        </p>
      )}
    </div>
  );
}
