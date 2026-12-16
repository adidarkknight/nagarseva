"use client";

import * as React from "react";
import { ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";

import { KycVerificationCard } from "@/components/kyc/KycVerificationCard";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Link } from "@/i18n/routing";
import { useAuthStore } from "@/lib/auth-store";

export default function KycPage() {
  const tAuth = useTranslations("auth");
  const tKyc = useTranslations("kyc");
  const user = useAuthStore((s) => s.user);

  if (!user) {
    return (
      <div className="flex h-full items-center justify-center overflow-hidden">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-primary" />
              {tKyc("title")}
            </CardTitle>
            <CardDescription>{tAuth("signedOutDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/auth" className="block">
              <Button className="w-full" data-testid="kyc-signin-cta">
                {tAuth("signInCta")}
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return <KycVerificationCard />;
}
