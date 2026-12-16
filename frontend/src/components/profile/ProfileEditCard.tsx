"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { useTranslations } from "next-intl";

import { AvatarCircle } from "@/components/profile/AvatarCircle";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  ApiError,
  fetchMyPrivateProfile,
  updateMyProfile,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";

export function ProfileEditCard() {
  const tPub = useTranslations("publicProfile");
  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const setUser = useAuthStore((s) => s.setUser);

  const { data: detail, refetch } = useQuery({
    queryKey: ["my-private-profile", user?.id],
    queryFn: fetchMyPrivateProfile,
    enabled: Boolean(accessToken),
  });

  const [fullName, setFullName] = React.useState(user?.full_name || "");
  const [bio, setBio] = React.useState(user?.bio || "");
  const [avatarUrl, setAvatarUrl] = React.useState(user?.avatar_url || "");
  const [emergencyName, setEmergencyName] = React.useState("");
  const [emergencyPhone, setEmergencyPhone] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  React.useEffect(() => {
    if (!detail) return;
    setFullName(detail.user.full_name || "");
    setBio(detail.user.bio || "");
    setAvatarUrl(detail.user.avatar_url || "");
    setEmergencyName(detail.emergency_contact_name || "");
    setEmergencyPhone(detail.emergency_contact_phone || "");
  }, [detail]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      const updated = await updateMyProfile({
        full_name: fullName.trim(),
        bio: bio.trim(),
        avatar_url: avatarUrl.trim() || null,
        emergency_contact_name: emergencyName.trim() || null,
        emergency_contact_phone: emergencyPhone.trim() || null,
      });
      setUser(updated.user);
      setFeedback({ type: "ok", text: tPub("savedFeedback") });
      await refetch();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.detail : String(err),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="flex flex-col">
      <CardHeader className="pb-2">
        <div className="flex items-center gap-3">
          <AvatarCircle fullName={fullName || user?.full_name || "NS"} avatarUrl={avatarUrl || null} />
          <CardTitle className="text-sm">{tPub("editTitle")}</CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium" htmlFor="edit-fullname">
                {tPub("fullNameLabel")}
              </label>
              <Input
                id="edit-fullname"
                data-testid="edit-fullname-input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                minLength={2}
                maxLength={160}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium" htmlFor="edit-avatar-preset">
                {tPub("avatarPresetLabel")}
              </label>
              <select
                id="edit-avatar-preset"
                data-testid="edit-avatar-preset"
                value={avatarUrl.startsWith("preset:") ? avatarUrl : ""}
                onChange={(e) => setAvatarUrl(e.target.value)}
                className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                <option value="">{tPub("avatarPresetDefault")}</option>
                <option value="preset:water-steward">{tPub("avatarPresetWater")}</option>
                <option value="preset:green-city">{tPub("avatarPresetLeaf")}</option>
                <option value="preset:town-guard">{tPub("avatarPresetShield")}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium" htmlFor="edit-bio">
              {tPub("bioLabel")}
            </label>
            <textarea
              id="edit-bio"
              data-testid="edit-bio-input"
              rows={2}
              maxLength={400}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder={tPub("bioPlaceholder")}
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium" htmlFor="edit-emerg-name">
                {tPub("emergencyNameLabel")}
              </label>
              <Input
                id="edit-emerg-name"
                data-testid="edit-emerg-name"
                value={emergencyName}
                onChange={(e) => setEmergencyName(e.target.value)}
                maxLength={120}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium" htmlFor="edit-emerg-phone">
                {tPub("emergencyPhoneLabel")}
              </label>
              <Input
                id="edit-emerg-phone"
                data-testid="edit-emerg-phone"
                value={emergencyPhone}
                onChange={(e) => setEmergencyPhone(e.target.value)}
                maxLength={24}
              />
            </div>
          </div>

          {feedback && (
            <p
              data-testid="edit-profile-feedback"
              className={
                feedback.type === "ok"
                  ? "rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200"
                  : "rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-800 dark:text-red-200"
              }
            >
              {feedback.text}
            </p>
          )}

          <Button type="submit" disabled={busy} data-testid="edit-profile-save-btn">
            <Save className="h-3.5 w-3.5" />
            {busy ? tPub("savingBtn") : tPub("saveProfileBtn")}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
