"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, KeyRound, ShieldCheck, Smartphone, UserCheck, Wrench } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { type AppLocale, LOCALE_METADATA, SUPPORTED_LOCALES } from "@/i18n/config";
import { Link, useRouter } from "@/i18n/routing";
import {
  ApiError,
  type DemoCityCode,
  FALLBACK_CITIES,
  checkUsernameAvailable,
  fetchCities,
  fetchCurrentCityDetail,
  passwordLogin,
  requestOtp,
  verifyOtp,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { useShellStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type EntryRole = "citizen" | "worker" | "admin";
type AuthMode = "login" | "signup";
type LoginMethod = "otp" | "password";
type Channel = "sms" | "email";

export function AuthWizard() {
  const activeLocale = useLocale() as AppLocale;
  const router = useRouter();
  const tAuth = useTranslations("auth");
  const tPrivacy = useTranslations("privacyPolicy");

  const setAuth = useAuthStore((s) => s.setAuth);
  const storeCityCode = useShellStore((s) => s.cityCode);
  const setStoreCityCode = useShellStore((s) => s.setCityCode);

  const [entryRole, setEntryRole] = React.useState<EntryRole>("citizen");
  const [mode, setMode] = React.useState<AuthMode>("login");
  const [loginMethod, setLoginMethod] = React.useState<LoginMethod>("otp");
  const [channel, setChannel] = React.useState<Channel>("sms");

  // Shared / Login state
  const [target, setTarget] = React.useState("");
  const [otp, setOtp] = React.useState("");
  const [otpSentMsg, setOtpSentMsg] = React.useState<string | null>(null);
  const [identifier, setIdentifier] = React.useState("");
  const [password, setPassword] = React.useState("");

  // Signup wizard state (4 steps)
  const [step, setStep] = React.useState(1);
  const [signupCity, setSignupCity] = React.useState<DemoCityCode>(storeCityCode);
  const [signupLang, setSignupLang] = React.useState<AppLocale>(activeLocale);
  const [fullName, setFullName] = React.useState("");
  const [username, setUsername] = React.useState("");
  const [usernameStatus, setUsernameStatus] = React.useState<{
    checking: boolean;
    available: boolean | null;
    reason: string | null;
  }>({ checking: false, available: null, reason: null });
  const [wardNumber, setWardNumber] = React.useState<number>(1);
  const [deptCode, setDeptCode] = React.useState("WATER");
  const [employeeId, setEmployeeId] = React.useState("");
  const [signupPassword, setSignupPassword] = React.useState("");
  const [dpdpConsent, setDpdpConsent] = React.useState(false);

  const [loading, setLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const { data: cities = FALLBACK_CITIES } = useQuery({
    queryKey: ["cities"],
    queryFn: () => fetchCities(signupCity, activeLocale),
    initialData: FALLBACK_CITIES,
  });

  const { data: cityDetail } = useQuery({
    queryKey: ["city-detail", signupCity],
    queryFn: () => fetchCurrentCityDetail(signupCity, activeLocale),
    enabled: mode === "signup",
  });

  // Switch admin entry point to login-only
  const handleEntryChange = (next: EntryRole) => {
    setEntryRole(next);
    setErrorMsg(null);
    if (next === "admin" && mode === "signup") {
      setMode("login");
    }
  };

  // Debounced live @username availability check
  React.useEffect(() => {
    if (mode !== "signup" || step !== 3) return;
    const cleaned = username.trim().replace(/^@/, "");
    if (cleaned.length < 3) {
      setUsernameStatus({ checking: false, available: null, reason: null });
      return;
    }
    setUsernameStatus({ checking: true, available: null, reason: null });
    const timer = window.setTimeout(async () => {
      try {
        const res = await checkUsernameAvailable(cleaned);
        setUsernameStatus({
          checking: false,
          available: res.available,
          reason: res.reason,
        });
      } catch {
        setUsernameStatus({ checking: false, available: null, reason: null });
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [username, mode, step]);

  const finishAuth = (
    accessToken: string,
    refreshToken: string,
    user: Parameters<typeof setAuth>[2]
  ) => {
    setAuth(accessToken, refreshToken, user);
    if (user.city_code && ["IND", "BPL", "MUM", "DEL"].includes(user.city_code)) {
      setStoreCityCode(user.city_code as DemoCityCode, "synthetic");
    }
    router.replace("/profile");
  };

  const handleSendOtp = async () => {
    setErrorMsg(null);
    setOtpSentMsg(null);
    if (!target.trim()) {
      setErrorMsg(tAuth("errorGeneric"));
      return;
    }
    setLoading(true);
    try {
      const res = await requestOtp(target.trim(), channel, mode, signupCity, activeLocale);
      setOtpSentMsg(res.demo_hint || tAuth("otpSentBanner"));
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : tAuth("errorGeneric"));
    } finally {
      setLoading(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      if (loginMethod === "otp") {
        const res = await verifyOtp(
          { target: target.trim(), otp: otp.trim(), channel, device_info: "web" },
          storeCityCode,
          activeLocale
        );
        finishAuth(res.access_token, res.refresh_token, res.user);
      } else {
        const res = await passwordLogin(
          identifier.trim(),
          password,
          storeCityCode,
          activeLocale
        );
        finishAuth(res.access_token, res.refresh_token, res.user);
      }
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : tAuth("errorGeneric"));
    } finally {
      setLoading(false);
    }
  };

  const handleDemoQuickLogin = async (demoUsername: string) => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await passwordLogin(demoUsername, "Demo@1234", storeCityCode, activeLocale);
      finishAuth(res.access_token, res.refresh_token, res.user);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : tAuth("errorGeneric"));
    } finally {
      setLoading(false);
    }
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const payload: Record<string, unknown> = {
        target: target.trim(),
        otp: otp.trim(),
        channel,
        role: entryRole === "worker" ? "worker" : "citizen",
        username: username.trim().replace(/^@/, ""),
        full_name: fullName.trim(),
        city_code: signupCity,
        ward_number: wardNumber,
        preferred_language: signupLang,
        consent_dpdp: dpdpConsent,
        device_info: "web",
      };
      if (signupPassword.trim().length >= 8) {
        payload.password = signupPassword;
      }
      if (entryRole === "worker") {
        payload.department_code = deptCode;
        payload.employee_id = employeeId.trim();
      }
      const res = await verifyOtp(payload, signupCity, signupLang);
      finishAuth(res.access_token, res.refresh_token, res.user);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : tAuth("errorGeneric"));
    } finally {
      setLoading(false);
    }
  };

  const canAdvanceStep = () => {
    if (step === 2) return target.trim().length >= 5 && otp.trim().length >= 4;
    if (step === 3) {
      const baseOk =
        fullName.trim().length >= 2 &&
        username.trim().replace(/^@/, "").length >= 3 &&
        usernameStatus.available !== false;
      if (entryRole === "worker") {
        return baseOk && employeeId.trim().length >= 2;
      }
      return baseOk;
    }
    return true;
  };

  const wards = cityDetail?.wards ?? Array.from({ length: 9 }, (_, idx) => ({
    id: `w-${idx + 1}`,
    ward_number: idx + 1,
    name: `Demo Ward ${idx + 1}`,
  }));
  const departments = cityDetail?.departments ?? [
    { id: "d-water", code: "WATER", name: "Water Supply", is_water_wing: true },
    { id: "d-san", code: "SANITATION", name: "Sanitation", is_water_wing: false },
    { id: "d-roads", code: "ROADS", name: "Roads & Streetlights", is_water_wing: false },
  ];

  return (
    <div className="mx-auto flex h-full w-full max-w-xl flex-col overflow-hidden">
      <Card className="flex h-full flex-col overflow-hidden">
        <CardHeader className="shrink-0 space-y-2 border-b border-border pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base sm:text-lg">
              {mode === "login" ? tAuth("signInTitle") : tAuth("signUpTitle")}
            </CardTitle>
            {mode === "signup" && (
              <Badge variant="secondary">{tAuth("stepIndicator", { step, total: 4 })}</Badge>
            )}
          </div>

          {/* 3 Entry Points: Citizen | Worker | Admin / Officer */}
          <div
            role="tablist"
            aria-label={tAuth("roleLabel")}
            className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-muted/60 p-1"
          >
            {(
              [
                ["citizen", tAuth("roleCitizen"), UserCheck],
                ["worker", tAuth("roleWorker"), Wrench],
                ["admin", tAuth("roleAdmin"), ShieldCheck],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={entryRole === key}
                data-testid={`entry-${key}`}
                onClick={() => handleEntryChange(key)}
                className={cn(
                  "flex min-h-[42px] items-center justify-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-medium leading-tight transition-colors sm:text-xs",
                  entryRole === key
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="break-words text-center">{label}</span>
              </button>
            ))}
          </div>

          {/* Sign In / Sign Up Switch (Citizen & Worker) */}
          {entryRole !== "admin" ? (
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted/40 p-1">
              {(["login", "signup"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  data-testid={`auth-mode-${m}`}
                  onClick={() => {
                    setMode(m);
                    setErrorMsg(null);
                    setStep(1);
                  }}
                  className={cn(
                    "min-h-[34px] rounded-lg text-xs font-semibold transition-colors",
                    mode === m
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {m === "login" ? tAuth("modeLogin") : tAuth("modeSignup")}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-muted-foreground">{tAuth("adminLoginOnlyNote")}</p>
          )}
        </CardHeader>

        {/* Scrollable Internal Form Body (body itself never scrolls) */}
        <CardContent className="flex-1 min-h-0 overflow-y-auto pt-4">
          {errorMsg && (
            <div
              role="alert"
              data-testid="auth-error"
              className="mb-3 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300"
            >
              {errorMsg}
            </div>
          )}

          {mode === "login" ? (
            <form onSubmit={handleLoginSubmit} className="space-y-3">
              <div className="flex gap-2">
                <Button
                  variant={loginMethod === "otp" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setLoginMethod("otp")}
                  className="flex-1"
                  data-testid="login-method-otp"
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  {tAuth("methodOtp")}
                </Button>
                <Button
                  variant={loginMethod === "password" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setLoginMethod("password")}
                  className="flex-1"
                  data-testid="login-method-password"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  {tAuth("methodPassword")}
                </Button>
              </div>

              {loginMethod === "otp" ? (
                <>
                  <div className="flex gap-2">
                    <Button
                      variant={channel === "sms" ? "secondary" : "outline"}
                      size="sm"
                      onClick={() => setChannel("sms")}
                      className="flex-1"
                    >
                      {tAuth("channelSms")}
                    </Button>
                    <Button
                      variant={channel === "email" ? "secondary" : "outline"}
                      size="sm"
                      onClick={() => setChannel("email")}
                      className="flex-1"
                    >
                      {tAuth("channelEmail")}
                    </Button>
                  </div>

                  <div className="flex gap-2">
                    <Input
                      value={target}
                      onChange={(e) => setTarget(e.target.value)}
                      placeholder={
                        channel === "sms" ? tAuth("phonePlaceholder") : tAuth("emailPlaceholder")
                      }
                      data-testid="login-target-input"
                      required
                    />
                    <Button
                      variant="outline"
                      onClick={handleSendOtp}
                      disabled={loading}
                      data-testid="send-otp-btn"
                      className="shrink-0"
                    >
                      {tAuth("sendOtp")}
                    </Button>
                  </div>

                  {otpSentMsg && (
                    <p className="rounded-xl bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-700 dark:text-emerald-300">
                      {otpSentMsg}
                    </p>
                  )}

                  <Input
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    placeholder={tAuth("otpLabel")}
                    data-testid="login-otp-input"
                    required
                  />
                </>
              ) : (
                <>
                  <Input
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={tAuth("identifierLabel")}
                    data-testid="login-identifier-input"
                    required
                  />
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={tAuth("passwordLabel")}
                    data-testid="login-password-input"
                    required
                  />
                </>
              )}

              <Button type="submit" disabled={loading} className="w-full" data-testid="login-submit">
                {loading ? tAuth("submitting") : tAuth("loginBtn")}
              </Button>

              {/* Demo Quick Login */}
              <div className="border-t border-border pt-3">
                <p className="mb-2 text-[11px] font-medium text-muted-foreground">
                  {tAuth("demoQuickTitle")}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={loading}
                    onClick={() => handleDemoQuickLogin("ind_citizen_1")}
                    data-testid="demo-login-citizen"
                  >
                    {tAuth("demoCitizen")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={loading}
                    onClick={() => handleDemoQuickLogin("ind_worker_1")}
                    data-testid="demo-login-worker"
                  >
                    {tAuth("demoWorker")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={loading}
                    onClick={() => handleDemoQuickLogin("ind_admin")}
                    data-testid="demo-login-admin"
                  >
                    {tAuth("demoAdmin")}
                  </Button>
                </div>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSignupSubmit} className="space-y-3">
              {step === 1 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold">{tAuth("step1Title")}</h3>
                  <div>
                    <label className="mb-1 block text-xs font-medium">{tAuth("cityField")}</label>
                    <select
                      value={signupCity}
                      onChange={(e) => setSignupCity(e.target.value as DemoCityCode)}
                      data-testid="signup-city-select"
                      className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"
                    >
                      {cities.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.name} ({c.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium">
                      {tAuth("languageField")}
                    </label>
                    <select
                      value={signupLang}
                      onChange={(e) => setSignupLang(e.target.value as AppLocale)}
                      data-testid="signup-lang-select"
                      className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"
                    >
                      {SUPPORTED_LOCALES.map((code) => (
                        <option key={code} value={code}>
                          {LOCALE_METADATA[code].nativeName} ({LOCALE_METADATA[code].englishName})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold">{tAuth("step2Title")}</h3>
                  <div className="flex gap-2">
                    <Button
                      variant={channel === "sms" ? "secondary" : "outline"}
                      size="sm"
                      onClick={() => setChannel("sms")}
                      className="flex-1"
                    >
                      {tAuth("channelSms")}
                    </Button>
                    <Button
                      variant={channel === "email" ? "secondary" : "outline"}
                      size="sm"
                      onClick={() => setChannel("email")}
                      className="flex-1"
                    >
                      {tAuth("channelEmail")}
                    </Button>
                  </div>

                  <div className="flex gap-2">
                    <Input
                      value={target}
                      onChange={(e) => setTarget(e.target.value)}
                      placeholder={
                        channel === "sms" ? tAuth("phonePlaceholder") : tAuth("emailPlaceholder")
                      }
                      data-testid="signup-target-input"
                    />
                    <Button
                      variant="outline"
                      onClick={handleSendOtp}
                      disabled={loading}
                      data-testid="signup-send-otp"
                      className="shrink-0"
                    >
                      {tAuth("sendOtp")}
                    </Button>
                  </div>

                  {otpSentMsg && (
                    <p className="rounded-xl bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-700 dark:text-emerald-300">
                      {otpSentMsg}
                    </p>
                  )}

                  <Input
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    placeholder={tAuth("otpLabel")}
                    data-testid="signup-otp-input"
                  />
                </div>
              )}

              {step === 3 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold">{tAuth("step3Title")}</h3>
                  <div>
                    <label className="mb-1 block text-xs font-medium">
                      {tAuth("fullNameLabel")}
                    </label>
                    <Input
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={tAuth("fullNamePlaceholder")}
                      data-testid="signup-fullname-input"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium">
                      {tAuth("usernameLabel")}
                    </label>
                    <Input
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder={tAuth("usernamePlaceholder")}
                      data-testid="signup-username-input"
                    />
                    {usernameStatus.checking && (
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {tAuth("usernameChecking")}
                      </p>
                    )}
                    {!usernameStatus.checking && usernameStatus.available === true && (
                      <p
                        data-testid="username-available-msg"
                        className="mt-1 flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-300"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {tAuth("usernameAvailable", {
                          username: username.trim().replace(/^@/, ""),
                        })}
                      </p>
                    )}
                    {!usernameStatus.checking && usernameStatus.available === false && (
                      <p
                        data-testid="username-taken-msg"
                        className="mt-1 text-[11px] text-red-600 dark:text-red-400"
                      >
                        {usernameStatus.reason ||
                          tAuth("usernameTaken", {
                            username: username.trim().replace(/^@/, ""),
                          })}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium">{tAuth("wardLabel")}</label>
                    <select
                      value={wardNumber}
                      onChange={(e) => setWardNumber(Number(e.target.value))}
                      data-testid="signup-ward-select"
                      className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"
                    >
                      {wards.map((w) => (
                        <option key={w.id} value={w.ward_number}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {entryRole === "worker" && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-medium">
                          {tAuth("departmentLabel")}
                        </label>
                        <select
                          value={deptCode}
                          onChange={(e) => setDeptCode(e.target.value)}
                          data-testid="signup-dept-select"
                          className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"
                        >
                          {departments.map((d) => (
                            <option key={d.id} value={d.code}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium">
                          {tAuth("employeeIdLabel")}
                        </label>
                        <Input
                          value={employeeId}
                          onChange={(e) => setEmployeeId(e.target.value)}
                          placeholder={tAuth("employeeIdPlaceholder")}
                          data-testid="signup-empid-input"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {step === 4 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold">{tAuth("step4Title")}</h3>
                  <div>
                    <label className="mb-1 block text-xs font-medium">
                      {tAuth("optionalPasswordLabel")}
                    </label>
                    <Input
                      type="password"
                      value={signupPassword}
                      onChange={(e) => setSignupPassword(e.target.value)}
                      placeholder={tAuth("passwordLabel")}
                      data-testid="signup-password-input"
                    />
                  </div>

                  <div className="rounded-xl border border-border bg-muted/50 p-3">
                    <p className="text-xs font-semibold">{tAuth("dpdpTitle")}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {tAuth("dpdpBody")}{" "}
                      <Link href="/privacy" className="underline text-primary">
                        {tPrivacy("linkLabel")}
                      </Link>
                    </p>
                    <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-xs font-medium">
                      <input
                        type="checkbox"
                        checked={dpdpConsent}
                        onChange={(e) => setDpdpConsent(e.target.checked)}
                        data-testid="signup-dpdp-checkbox"
                        className="h-4 w-4 rounded border-border"
                      />
                      <span>{tAuth("dpdpAgree")}</span>
                    </label>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-2">
                <Button
                  variant="outline"
                  onClick={() => setStep((s) => Math.max(1, s - 1))}
                  disabled={step === 1 || loading}
                  data-testid="wizard-back-btn"
                >
                  {tAuth("backBtn")}
                </Button>

                {step < 4 ? (
                  <Button
                    onClick={() => setStep((s) => Math.min(4, s + 1))}
                    disabled={!canAdvanceStep() || loading}
                    data-testid="wizard-next-btn"
                  >
                    {tAuth("nextBtn")}
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    disabled={!dpdpConsent || loading}
                    data-testid="wizard-submit-btn"
                  >
                    {loading ? tAuth("submitting") : tAuth("finishSignup")}
                  </Button>
                )}
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
