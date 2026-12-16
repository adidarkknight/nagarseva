"use client";

import * as React from "react";
import { Download, Shield, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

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
  deleteMyData,
  type DpdpExportResponse,
  exportMyData,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";

export function DpdpPrivacyCard() {
  const tKyc = useTranslations("kyc");
  const tPrivacy = useTranslations("privacyPolicy");
  const clearAuth = useAuthStore((s) => s.clearAuth);

  const [exportData, setExportData] = React.useState<DpdpExportResponse | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const handleExport = async () => {
    setError(null);
    setBusy(true);
    try {
      const payload = await exportMyData();
      setExportData(payload);
    } catch (eObj) {
      setError(eObj instanceof ApiError ? eObj.detail : String(eObj));
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = () => {
    if (!exportData) return;
    const blob = new Blob([JSON.stringify(exportData, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "nagarseva-my-data.json";
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async () => {
    setError(null);
    setBusy(true);
    try {
      await deleteMyData();
      clearAuth();
    } catch (eObj) {
      setError(eObj instanceof ApiError ? eObj.detail : String(eObj));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Shield className="h-4 w-4 text-primary" />
            {tKyc("privacyTitle")}
          </CardTitle>
          <CardDescription className="text-xs">{tKyc("privacySubtitle")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={handleExport}
              data-testid="dpdp-export-btn"
            >
              <Download className="h-3.5 w-3.5" />
              {tKyc("exportBtn")}
            </Button>
            <Link href="/privacy">
              <Button type="button" variant="ghost" data-testid="dpdp-policy-link">
                {tPrivacy("linkLabel")}
              </Button>
            </Link>
          </div>
          {exportData && (
            <div className="space-y-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs">
              <p data-testid="dpdp-export-ready">
                {tKyc("exportReady", { count: exportData.kyc_records.length })}
              </p>
              <Button
                type="button"
                size="sm"
                onClick={handleDownload}
                data-testid="dpdp-download-btn"
              >
                {tKyc("downloadJsonBtn")}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border-red-500/30">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm text-red-700 dark:text-red-300">
            <Trash2 className="h-4 w-4" />
            {tKyc("deleteTitle")}
          </CardTitle>
          <CardDescription className="text-xs">{tKyc("deleteWarning")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {error && (
            <p className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700">
              {error}
            </p>
          )}
          {!confirmDelete ? (
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
              data-testid="dpdp-delete-prompt-btn"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {tKyc("deleteConfirmBtn")}
            </Button>
          ) : (
            <div className="space-y-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3">
              <p className="text-xs font-medium text-red-900 dark:text-red-200">
                {tKyc("deleteConfirmPrompt")}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={busy}
                  onClick={handleDelete}
                  data-testid="dpdp-delete-confirm-btn"
                >
                  {tKyc("deleteConfirmBtn")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
