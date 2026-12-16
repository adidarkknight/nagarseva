"use client";

import { Lock, Shield } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Link } from "@/i18n/routing";

export default function PrivacyPolicyPage() {
  const t = useTranslations("privacyPolicy");

  const sections = [
    [t("sec1Title"), t("sec1Body")],
    [t("sec2Title"), t("sec2Body")],
    [t("sec3Title"), t("sec3Body")],
    [t("sec4Title"), t("sec4Body")],
  ] as const;

  return (
    <div className="mx-auto flex h-full w-full max-w-2xl flex-col gap-3 overflow-hidden">
      <Card className="shrink-0">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Shield className="h-4 w-4 text-primary" />
            {t("title")}
          </CardTitle>
          <CardDescription className="text-xs">{t("subtitle")}</CardDescription>
        </CardHeader>
      </Card>

      <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <CardContent className="min-h-0 flex-1 space-y-3 overflow-y-auto pt-4">
          {sections.map(([heading, body]) => (
            <div key={heading} className="rounded-xl border border-border bg-muted/25 p-3">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                <Lock className="h-3.5 w-3.5 shrink-0 text-primary" />
                {heading}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{body}</p>
            </div>
          ))}
          <Link href="/profile" className="block pt-1">
            <Button variant="outline" size="sm" data-testid="privacy-manage-btn">
              {t("manageBtn")}
            </Button>
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
