import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Compass,
  Droplets,
  Flame,
  PlusCircle,
  ShieldAlert,
  Sparkles,
  ThermometerSun,
  Wind,
  Wrench,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Complaint, User, WeatherAqiData } from '../lib/types';
import { useI18n } from '../i18n';
import { FadeSection, MetricCard } from './ui/MotionPrimitives';

export type AppTab = 'home' | 'complaints' | 'file' | 'water' | 'civic' | 'ops' | 'profile';

interface HomeViewProps {
  user: User | null;
  onNavigate: (tab: AppTab) => void;
  onOpenTicket: (id: string) => void;
  onOpenAi: () => void;
  onOpenSos: () => void;
  onNotify: (msg: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  user,
  onNavigate,
  onOpenTicket,
  onOpenAi,
  onOpenSos,
  onNotify,
}) => {
  const { t, formatNumber } = useI18n();
  const [weather, setWeather] = useState<WeatherAqiData | null>(null);
  const [weatherRegion, setWeatherRegion] = useState('Indore Central');
  const [stats, setStats] = useState<{
    totals: { total: number; pending: number; ongoing: number; resolved: number };
    slaCompliancePct: number;
  } | null>(null);
  const [recent, setRecent] = useState<Complaint[]>([]);
  const [streak, setStreak] = useState<{ current_streak: number; checkedToday: boolean }>({
    current_streak: 4,
    checkedToday: false,
  });

  const WEATHER_REGIONS: Array<{ label: string; city: string; lat: number; lng: number }> = [
    { label: 'Indore Central', city: 'Indore', lat: 22.7196, lng: 75.8577 },
    { label: 'Bhagirathpura (Ward 4)', city: 'Indore - Bhagirathpura', lat: 22.7435, lng: 75.8572 },
    { label: 'Vijay Nagar (Ward 3)', city: 'Indore - Vijay Nagar', lat: 22.7524, lng: 75.8955 },
    { label: 'Bhopal', city: 'Bhopal', lat: 23.2599, lng: 77.4126 },
    { label: 'Ujjain', city: 'Ujjain', lat: 23.1765, lng: 75.7885 },
  ];

  useEffect(() => {
    const reg = WEATHER_REGIONS.find((r) => r.label === weatherRegion) || WEATHER_REGIONS[0];
    apiFetch<{ weather: WeatherAqiData }>(
      `/civic/weather?lat=${reg.lat}&lng=${reg.lng}&city=${encodeURIComponent(reg.city)}`
    )
      .then((r) => setWeather(r.weather))
      .catch(() => {});
  }, [weatherRegion]);

  useEffect(() => {
    apiFetch<{ totals: { total: number; pending: number; ongoing: number; resolved: number }; slaCompliancePct: number }>(
      '/civic/stats/public'
    )
      .then((r) => setStats(r))
      .catch(() => {});
    apiFetch<{ items: Complaint[] }>('/complaints?sort=priority&limit=4')
      .then((r) => setRecent(r.items))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return;
    apiFetch<{ streak?: { current_streak: number; last_checkin_ist_date?: string } }>('/gamification/me')
      .then((r) => {
        const istDate = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
        setStreak({
          current_streak: r.streak?.current_streak || 1,
          checkedToday: r.streak?.last_checkin_ist_date === istDate,
        });
      })
      .catch(() => {});
  }, [user]);

  const handleCheckIn = async () => {
    if (!user) {
      onNavigate('profile');
      return;
    }
    try {
      const res = await apiFetch<{ current_streak?: number; alreadyCheckedIn?: boolean }>('/gamification/streak-checkin', {
        method: 'POST',
      });
      setStreak({ current_streak: res.current_streak || streak.current_streak, checkedToday: true });
      onNotify(t('home.streak_done'));
    } catch (e) {
      onNotify(e instanceof Error ? e.message : t('common.error_generic'));
    }
  };

  return (
    <div className="space-y-5 pb-6">
      {/* Hero Section */}
      <FadeSection>
        <section className="relative overflow-hidden rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-900 text-white shadow-sm">
          <img
            src="/src/assets/images/civic_skyline_banner_1797506912612.jpg"
            alt={t('app.name')}
            className="absolute inset-0 h-full w-full object-cover opacity-30"
          />
          <div className="absolute inset-0 bg-gradient-to-br from-red-900/95 via-red-700/90 to-orange-600/85" />
          <div className="relative p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
            <div className="max-w-2xl space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular font-semibold tracking-wide uppercase text-amber-200">
                <span>SYS // {t('app.name')}</span>
                <span>·</span>
                <span>Report. Track. Resolved with proof.</span>
              </div>
              <h1 className="text-xl sm:text-3xl font-bold tracking-tight leading-snug">{t('home.hero_title')}</h1>
              <p className="text-sm sm:text-base text-orange-50/90 leading-relaxed">{t('home.hero_sub')}</p>
              <div className="flex flex-wrap gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('file')}
                  className="min-h-11 px-4 py-2.5 rounded-xl bg-orange-400 hover:bg-orange-300 text-slate-950 font-bold text-sm inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  {t('home.file_cta')}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('complaints')}
                  className="min-h-11 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 font-semibold text-sm inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  {t('nav.complaints')}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('water')}
                  className="min-h-11 px-4 py-2.5 rounded-xl bg-red-950/70 hover:bg-red-950 text-white border border-orange-300/30 font-semibold text-sm inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Droplets className="w-4 h-4 text-orange-300" />
                  {t('home.tanker_cta')}
                </button>
              </div>
            </div>

            {/* Streak Mini Card */}
            <div className="shrink-0 rounded-xl bg-white/10 backdrop-blur-md border border-white/15 p-4 min-w-[210px] space-y-2.5">
              <div className="flex items-center justify-between text-xs text-slate-200">
                <span className="font-medium">{t('home.streak_title')}</span>
                <Flame className="w-4 h-4 text-amber-400" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold tabular-nums">{formatNumber(streak.current_streak)}</span>
                <span className="text-xs text-slate-300">{t('home.streak_days')}</span>
              </div>
              <button
                type="button"
                onClick={handleCheckIn}
                disabled={streak.checkedToday}
                className="w-full min-h-10 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:bg-emerald-500/30 disabled:text-emerald-200 text-slate-950 text-xs font-semibold transition-colors cursor-pointer"
              >
                {streak.checkedToday ? t('home.streak_done') : t('home.streak_checkin')}
              </button>
            </div>
          </div>
        </section>
      </FadeSection>

      {/* Mobile Quick Shortcuts to Civic Hub, Ops & SOS */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 lg:hidden">
        <button
          type="button"
          onClick={() => onNavigate('civic')}
          className="surface-card min-h-11 rounded-xl px-3 py-2.5 text-left flex items-center gap-2 text-xs font-semibold"
        >
          <Compass className="w-4 h-4 text-sky-600 shrink-0" />
          <span className="truncate">{t('nav.civic')}</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('ops')}
          className="surface-card min-h-11 rounded-xl px-3 py-2.5 text-left flex items-center gap-2 text-xs font-semibold"
        >
          <Wrench className="w-4 h-4 text-teal-600 shrink-0" />
          <span className="truncate">{t('nav.ops')}</span>
        </button>
        <button
          type="button"
          onClick={onOpenAi}
          className="surface-card min-h-11 rounded-xl px-3 py-2.5 text-left flex items-center gap-2 text-xs font-semibold"
        >
          <Sparkles className="w-4 h-4 text-indigo-500 shrink-0" />
          <span className="truncate">{t('topbar.ai')}</span>
        </button>
        <button
          type="button"
          onClick={onOpenSos}
          className="min-h-11 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3 py-2.5 text-left flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300"
        >
          <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
          <span className="truncate">{t('topbar.sos')}</span>
        </button>
      </section>

      {/* Transparency 4-KPI Strip */}
      <FadeSection delayMs={40}>
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <MetricCard label={t('home.kpi_submitted')} value={formatNumber(stats?.totals.total ?? 6)} />
          <MetricCard
            label={t('home.kpi_ongoing')}
            value={formatNumber(stats?.totals.ongoing ?? 4)}
            toneClass="text-sky-600 dark:text-sky-400"
          />
          <MetricCard
            label={t('home.kpi_resolved')}
            value={formatNumber(stats?.totals.resolved ?? 1)}
            toneClass="text-emerald-600 dark:text-emerald-400"
          />
          <MetricCard
            label={t('home.kpi_sla')}
            value={`${formatNumber(stats?.slaCompliancePct ?? 86)}%`}
            toneClass="text-teal-600 dark:text-teal-400"
          />
        </section>
      </FadeSection>

      {/* Live System-Topology Pipeline */}
      <section className="surface-card rounded-2xl p-4 space-y-2.5">
        <div className="font-mono-tabular text-[11px] uppercase tracking-wider text-red-600 dark:text-orange-400 font-bold">
          LIVE // CIVIC RESOLUTION TOPOLOGY
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
          {[
            { label: '1. Reported', val: stats?.totals.total ?? 0, cls: 'border-red-200 dark:border-red-900/50' },
            { label: '2. Pending', val: stats?.totals.pending ?? 0, cls: 'border-orange-200 dark:border-orange-900/50' },
            { label: '3. In Progress', val: stats?.totals.ongoing ?? 0, cls: 'border-amber-200 dark:border-amber-900/50' },
            { label: '4. Proof Verified', val: stats?.totals.resolved ?? 0, cls: 'border-emerald-200 dark:border-emerald-900/50' },
            { label: '5. SLA Rate', val: `${stats?.slaCompliancePct ?? 92}%`, cls: 'border-red-300 dark:border-orange-700/50' },
          ].map((node) => (
            <div key={node.label} className={`rounded-xl border ${node.cls} bg-orange-50/40 dark:bg-white/[0.03] px-3 py-2 flex items-center justify-between`}>
              <span className="font-medium truncate">{node.label}</span>
              <span className="font-mono-tabular font-bold text-red-700 dark:text-orange-300">{node.val}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Main Split: Priority Ward Issues + Weather/Water Snapshot */}
      <FadeSection delayMs={80}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section className="surface-card lg:col-span-7 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold tracking-tight">{t('home.recent_title')}</h2>
              <button
                type="button"
                onClick={() => onNavigate('complaints')}
                className="text-xs font-semibold text-sky-700 dark:text-sky-400 inline-flex items-center gap-1 hover:underline cursor-pointer"
              >
                {t('home.view_all')}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {recent.map((c) => (
                <div
                  key={c.id}
                  onClick={() => onOpenTicket(c.id)}
                  className="py-3 first:pt-1 last:pb-1 flex items-start justify-between gap-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-white/[0.03] rounded-lg px-2 -mx-2 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-300">
                        {c.ticket_id}
                      </span>
                      <span>·</span>
                      <span className="truncate">{c.ward_name}</span>
                      <span>·</span>
                      <span>{t(`priority.${c.priority_band}`)}</span>
                    </div>
                    <div className="text-sm font-semibold truncate">{c.title}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {t(`status.${c.status}`)} · +{formatNumber(c.supporters_count)}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono-tabular text-xs font-bold px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#161f33] text-slate-700 dark:text-slate-200">
                    {formatNumber(c.priority_score)}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Weather + Water Conservation Card */}
          <section className="lg:col-span-5 space-y-4">
            <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold tracking-tight flex items-center gap-2">
                  <ThermometerSun className="w-4 h-4 text-amber-500" />
                  {t('home.weather_title')}
                </h2>
                <select
                  value={weatherRegion}
                  onChange={(e) => setWeatherRegion(e.target.value)}
                  aria-label="City or Ward"
                  className="text-xs rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161f33] px-2 py-1 text-slate-700 dark:text-slate-200"
                >
                  {WEATHER_REGIONS.map((r) => (
                    <option key={r.label} value={r.label}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              {weather ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-3xl font-bold tabular-nums">{weather.temperatureC}°C</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {t('home.humidity')}: {weather.humidityPct}% · {t('home.rain')}: {weather.rainChancePct}%
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="inline-flex items-center gap-1.5 text-sm font-bold tabular-nums text-amber-600 dark:text-amber-400">
                        <Wind className="w-4 h-4" />
                        {t('home.aqi_label')} {weather.aqi}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 uppercase">{weather.aqiCategory}</div>
                    </div>
                  </div>
                  {weather.alerts.length > 0 && (
                    <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 p-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                      <span>{weather.alerts[0]}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-xs text-slate-500">{t('common.loading')}</div>
              )}
            </div>

            <div
              onClick={() => onNavigate('water')}
              className="surface-card surface-interactive group relative overflow-hidden rounded-2xl cursor-pointer"
            >
              <img
                src="/src/assets/images/water_conservation_card_1797506912305.jpg"
                alt={t('water.title')}
                className="h-32 w-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
              />
              <div className="p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold">{t('water.title')}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {t('water.tab_batch')} · {t('water.tab_crisis')}
                  </div>
                </div>
                <CheckCircle2 className="w-5 h-5 text-teal-600 shrink-0" />
              </div>
            </div>
          </section>
        </div>
      </FadeSection>
    </div>
  );
};
