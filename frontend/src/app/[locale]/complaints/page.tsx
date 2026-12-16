"use client";

import { useTranslations } from "next-intl";

import { ComplaintFeed } from "@/components/complaints/ComplaintFeed";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Link } from "@/i18n/routing";

export default function ComplaintsPage() {
  const tNav = useTranslations("nav");
  const tPages = useTranslations("pages");

  return (
    <div className="flex h-full flex-col gap-2.5 overflow-hidden">
      <Card className="shrink-0">
        <CardHeader className="py-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <CardTitle className="truncate text-base">{tNav("complaints")}</CardTitle>
              <CardDescription className="line-clamp-1 text-xs">{tPages("complaintsDesc")}</CardDescription>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <div className="hidden lg:flex gap-1.5">
                <Badge variant="pending">{tPages("complaintsBadge1")}</Badge>
                <Badge variant="default">{tPages("complaintsBadge2")}</Badge>
              </div>
              <Link href="/file">
                <Button size="sm" data-testid="feed-file-cta">
                  + {tNav("file")}
                </Button>
              </Link>
            </div>
          </div>
        </CardHeader>
      </Card>

      <div className="min-h-0 flex-1 overflow-hidden">
        <ComplaintFeed />
      </div>
    </div>
  );
}
