"use client";

import { useTranslations } from "next-intl";

import { MediaUploadPanel } from "@/components/media/MediaUploadPanel";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuthStore } from "@/lib/auth-store";

export default function FileComplaintPage() {
  const tNav = useTranslations("nav");
  const tPages = useTranslations("pages");
  const user = useAuthStore((s) => s.user);

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden">
      <Card className="shrink-0">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">+ {tNav("file")}</CardTitle>
              <CardDescription className="text-xs">{tPages("fileDesc")}</CardDescription>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Badge variant="secondary">{tPages("fileBadge1")}</Badge>
              <Badge variant="resolved">{tPages("fileBadge2")}</Badge>
            </div>
          </div>
        </CardHeader>
      </Card>

      <div className={user ? "min-h-0 flex-1 overflow-hidden" : "flex flex-1 items-center justify-center overflow-hidden"}>
        <MediaUploadPanel />
      </div>
    </div>
  );
}
