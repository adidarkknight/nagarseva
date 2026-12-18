import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Compass,
  Droplets,
  PlusCircle,
  ShieldAlert,
  Sun,
  ThumbsUp,
  Trophy,
  Wind,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Complaint, User, WeatherAqiData } from '../lib/types';

interface NoticeItem {
  id: string;
  kind: string;
  title_en: string;
  summary_en: string;
  last_verified_at: string;
}
import { useI18n } from '../i18n';
import { CivicWheelMark, EmptyState, ErrorBanner, GameButton, RankMedal, SkeletonList } from './ui/GameUI';

export type AppTab = 'home' | 'complaints' | 'file' | 'water' | 'civic' | 'ops' | 'profile';

interface HomeViewProps {
  user: User | null;
  onNavigate: (tab: AppTab) => void;
  onOpenTicket: (id: string) => void;
  onOpenSos: () => void;
  onNotify?: (msg: string) => void;
}

const WEATHER_REGIONS: Array<{ label: string; city: string; lat: number; lng: number }> = [
  { label: 'Indore · Ward 12', city: 'Indore', lat: 22.7196, lng: 75.8577 },
  { label: 'Bhagirathpura · Ward 4', city: 'Indore - Bhagirathpura', lat: 22.7435, lng: 75.8572 },
  { label: 'Vijay Nagar · Ward 3', city: 'Indore - Vijay Nagar', lat: 22.7524, lng: 75.8955 },
  { label: 'Bhopal', city: 'Bhopal', lat: 23.2599, lng: 77.4126 },
  { label: 'Ujjain', city: 'Ujjain', lat: 23.1765, lng: 75.7885 },
];

const AQI_META: Record<WeatherAqiData['aqiCategory'], { bg: string; label: string; tip: string }> = {
  good: { bg: '#1F6B4A', label: 'Good', tip: 'Air quality is clean for outdoor work.' },
  moderate: { bg: '#B45F06', label: 'Moderate', tip: 'Sensitive groups should limit long exertion.' },
  poor: { bg: '#B3261E', label: 'Poor', tip: 'Wear a mask near heavy traffic corridors.' },
  severe: { bg: '#7A1F3D', label: 'Severe', tip: 'Avoid outdoor exertion; keep windows closed.' },
};

function deriveWeatherWarning(w: WeatherAqiData | null): string | null {
  if (!w) return null;
  const tomorrow = w.forecast?.[1];
  if (tomorrow && tomorrow.rainPct >= 45) {
    return 'Rain expected tomorrow: clear drains near your home.';
  }
  if (w.temperatureC >= 38) {
    return 'High heat alert: carry water and avoid midday sun.';
  }
  if (w.aqi >= 150) {
    return 'Elevated AQI: avoid burning waste and wear a mask outdoors.';
  }
  return w.alerts?.[0] || null;
}

export const HomeView: React.FC<HomeViewProps> = ({
  user,
  onNavigate,
  onOpenTicket,
  onOpenSos,
}) => {
  const { t, formatNumber } = useI18n();
  const [weather, setWeather] = useState<WeatherAqiData | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [weatherDetails, setWeatherDetails] = useState(false);
  const [weatherRegion, setWeatherRegion] = useState('Indore · Ward 12');

  const [panelTab, setPanelTab] = useState<'ward' | 'notices' | 'leaders'>('ward');
  const [wardComplaints, setWardComplaints] = useState<Complaint[]>([]);
  const [publicStats, setPublicStats] = useState<{
    totals: { total: number; pending: number; ongoing: number; resolved: number };
    slaCompliancePct: number;
  } | null>(null);
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [topCitizens, setTopCitizens] = useState<
    Array<{ id: string; username: string; full_name: string; points: number; rank: number }>
  >([]);
  const [panelLoading, setPanelLoading] = useState(true);
  const [panelError, setPanelError] = useState<string | null>(null);

  useEffect(() => {
    const reg = WEATHER_REGIONS.find((r) => r.label === weatherRegion) || WEATHER_REGIONS[0];
    setWeatherLoading(true);
    apiFetch<{ weather: WeatherAqiData }>(
      `/civic/weather?lat=${reg.lat}&lng=${reg.lng}&city=${encodeURIComponent(reg.city)}`
    )
      .then((r) => setWeather(r.weather))
      .catch(() => {})
      .finally(() => setWeatherLoading(false));
  }, [weatherRegion]);

  const loadHomePanel = useCallback(() => {
    setPanelLoading(true);
    setPanelError(null);
    Promise.all([
      apiFetch<{ items: Complaint[] }>('/complaints?sort=priority&limit=3'),
      apiFetch<{ totals: { total: number; pending: number; ongoing: number; resolved: number }; slaCompliancePct: number }>(
        '/civic/stats/public'
      ),
      apiFetch<{ items: NoticeItem[] }>('/civic/glance'),
      apiFetch<{ leaderboard: typeof topCitizens }>('/gamification/leaderboard?type=citizen'),
    ])
      .then(([compRes, statsRes, glanceRes, lbRes]) => {
        setWardComplaints(compRes.items.slice(0, 3));
        setPublicStats(statsRes);
        setNotices((glanceRes.items || []).slice(0, 4));
        setTopCitizens((lbRes.leaderboard || []).slice(0, 3));
      })
      .catch((e) => setPanelError(e instanceof Error ? e.message : t('common.error_generic')))
      .finally(() => setPanelLoading(false));
  }, [t]);

  useEffect(() => {
    loadHomePanel();
  }, [loadHomePanel]);

  const firstName = user?.full_name?.split(' ')[0] || '';
  const aqiInfo = weather ? AQI_META[weather.aqiCategory] || AQI_META.moderate : AQI_META.good;
  const warningText = deriveWeatherWarning(weather);

  return (
    <div className="max-w-5xl mx-auto space-y-3.5 pb-16 lg:pb-4 animate-fade-up">
      {/* a. Greeting Row */}
      <section className="flex items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            style={{ color: 'var(--ns-role-accent)' }}
            className="w-9 h-9 rounded-xl border border-[var(--ns-border-solid)] bg-[var(--ns-bg-surface)] flex items-center justify-center shrink-0"
          >
            <CivicWheelMark size={22} />
          </span>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold leading-tight truncate">
              {firstName ? `Namaste, ${firstName}` : t('app.name')}
            </h1>
            <p className="text-xs font-medium truncate" style={{ color: 'var(--ns-text-muted)' }}>
              {weatherRegion} · Madhya Pradesh
            </p>
          </div>
        </div>

        <select
          value={weatherRegion}
          onChange={(e) => setWeatherRegion(e.target.value)}
          aria-label="City or Ward"
          style={{
            backgroundColor: 'var(--ns-bg-surface)',
            borderColor: 'var(--ns-border-solid)',
          }}
          className="min-h-9 px-2.5 rounded-lg border text-xs font-semibold cursor-pointer"
        >
          {WEATHER_REGIONS.map((r) => (
            <option key={r.label} value={r.label}>
              {r.label}
            </option>
          ))}
        </select>
      </section>

      {/* Main Calm 2-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
        {/* Left Column: Bhumi-Setu Dark Navy Weather + AQI Card + Actions */}
        <div className="lg:col-span-6 space-y-3">
          {/* b. Bhumi-Setu Weather + AQI Card */}
          <section className="rounded-2xl bg-[#0F2A43] text-white border border-[#24486B] shadow-sm overflow-hidden jali-bg">
            {weatherLoading && !weather ? (
              <div className="p-4 space-y-3">
                <div className="h-8 w-1/2 rounded-lg bg-white/10 animate-pulse" />
                <div className="h-14 w-full rounded-lg bg-white/10 animate-pulse" />
              </div>
            ) : weather ? (
              <div className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-num text-3xl sm:text-4xl font-bold leading-none">
                      {weather.temperatureC}°C
                    </div>
                    <div className="text-xs text-[#BFD3E6] mt-1">
                      Feels {weather.feelsLikeC}°C · {weather.source}
                    </div>
                  </div>
                  <div className="text-right space-y-1">
                    <span
                      style={{ backgroundColor: aqiInfo.bg }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold text-white"
                    >
                      <Wind className="w-3.5 h-3.5" />
                      <span className="font-num text-sm">AQI {weather.aqi}</span>
                      <span>· {aqiInfo.label}</span>
                    </span>
                    <div className="text-[11px] text-[#BFD3E6] max-w-[210px] truncate">{aqiInfo.tip}</div>
                  </div>
                </div>

                {/* 5-Day Forecast Row */}
                <div className="grid grid-cols-5 gap-1.5 pt-1">
                  {(weather.forecast || []).slice(0, 5).map((d, idx) => (
                    <div
                      key={d.day}
                      className={`rounded-xl px-1.5 py-2 text-center border ${
                        idx === 0
                          ? 'bg-[#173D5E] border-[#E8962E]'
                          : 'bg-[#0C2135] border-white/10'
                      }`}
                    >
                      <div className="text-[11px] font-bold">{idx === 0 ? 'Today' : d.day}</div>
                      <div className="my-1 flex justify-center">
                        {d.rainPct >= 40 ? (
                          <CloudRain className="w-4 h-4 text-[#7DD3FC]" />
                        ) : (
                          <Sun className="w-4 h-4 text-[#E8962E]" />
                        )}
                      </div>
                      <div className="font-num text-xs font-bold">
                        {d.maxC}° <span className="text-[#94B3CE]">{d.minC}°</span>
                      </div>
                      <div className="mt-1 h-1 w-full rounded-full bg-white/15 overflow-hidden">
                        <div className="h-full bg-[#38BDF8]" style={{ width: `${Math.min(100, d.rainPct)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Details Toggle (Humidity + Wind) */}
                <div className="flex items-center justify-between pt-0.5">
                  <button
                    type="button"
                    onClick={() => setWeatherDetails((v) => !v)}
                    className="text-xs font-bold text-[#BFD3E6] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Details</span>
                    {weatherDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                  {weatherDetails && (
                    <div className="text-xs font-num text-[#E2EEF8] flex items-center gap-3">
                      <span>Humidity {weather.humidityPct}%</span>
                      <span>Wind {weather.windKph} km/h</span>
                      <span>Rain {weather.rainChancePct}%</span>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-4 text-xs text-[#BFD3E6]">Weather offline — showing cached baseline</div>
            )}

            {warningText && (
              <div className="px-4 py-2 bg-[#163654] border-t border-white/10 flex items-center gap-2 text-xs text-[#FDE68A] font-medium">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[#E8962E]" />
                <span className="truncate">{warningText}</span>
              </div>
            )}
          </section>

          {/* c. Main CTA + 4 Muted Feature Tiles */}
          <div className="space-y-2.5">
            <GameButton
              variant="report"
              fullWidth
              icon={<PlusCircle className="w-5 h-5" />}
              onClick={() => onNavigate('file')}
              className="text-base"
            >
              {t('home.file_cta')}
            </GameButton>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <GameButton variant="water" icon={<Droplets className="w-4 h-4" />} onClick={() => onNavigate('water')}>
                {t('home.tanker_cta')}
              </GameButton>
              <GameButton variant="track" icon={<CheckCircle2 className="w-4 h-4" />} onClick={() => onNavigate('complaints')}>
                {t('nav.complaints')}
              </GameButton>
              <GameButton variant="near" icon={<Compass className="w-4 h-4" />} onClick={() => onNavigate('civic')}>
                {t('nav.civic')}
              </GameButton>
              <GameButton variant="sos" icon={<ShieldAlert className="w-4 h-4" />} onClick={onOpenSos}>
                {t('topbar.sos')}
              </GameButton>
            </div>
          </div>
        </div>

        {/* Right Column: d. Tabbed Ward / City Notices / Top Citizens Panel */}
        <section className="lg:col-span-6 surface-card p-4 space-y-3">
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--ns-bg-elevated)] border border-[var(--ns-border-solid)]">
            {(
              [
                { id: 'ward', label: 'My ward' },
                { id: 'notices', label: 'City notices' },
                { id: 'leaders', label: 'Top citizens' },
              ] as const
            ).map((tb) => (
              <button
                key={tb.id}
                type="button"
                onClick={() => setPanelTab(tb.id)}
                style={
                  panelTab === tb.id
                    ? { backgroundColor: '#0F2A43', color: '#FFFFFF' }
                    : { color: 'var(--ns-text-muted)' }
                }
                className="min-h-9 rounded-lg text-xs font-bold cursor-pointer transition-colors"
              >
                {tb.label}
              </button>
            ))}
          </div>

          {panelLoading ? (
            <SkeletonList rows={3} />
          ) : panelError ? (
            <ErrorBanner message={panelError} retryLabel={t('common.retry')} onRetry={loadHomePanel} />
          ) : (
            <div className="max-h-72 panel-scroll space-y-2.5 pr-0.5">
              {panelTab === 'ward' && (
                <>
                  {publicStats && (
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-lg border border-[var(--ns-border-solid)] bg-[var(--ns-bg-elevated)] py-1.5 px-2">
                        <div className="text-[11px]" style={{ color: 'var(--ns-text-muted)' }}>Pending</div>
                        <div className="font-num text-lg font-bold">{formatNumber(publicStats.totals.pending)}</div>
                      </div>
                      <div className="rounded-lg border border-[var(--ns-border-solid)] bg-[var(--ns-bg-elevated)] py-1.5 px-2">
                        <div className="text-[11px]" style={{ color: 'var(--ns-text-muted)' }}>Ongoing</div>
                        <div className="font-num text-lg font-bold text-[#0B5C8A] dark:text-[#7DD3FC]">
                          {formatNumber(publicStats.totals.ongoing)}
                        </div>
                      </div>
                      <div className="rounded-lg border border-[var(--ns-border-solid)] bg-[var(--ns-bg-elevated)] py-1.5 px-2">
                        <div className="text-[11px]" style={{ color: 'var(--ns-text-muted)' }}>Resolved</div>
                        <div className="font-num text-lg font-bold text-[#1F6B4A] dark:text-[#6EE7B7]">
                          {formatNumber(publicStats.totals.resolved)}
                        </div>
                      </div>
                    </div>
                  )}

                  {wardComplaints.length === 0 ? (
                    <EmptyState title={t('complaints.empty')} actionLabel={t('home.file_cta')} onAction={() => onNavigate('file')} />
                  ) : (
                    wardComplaints.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onOpenTicket(c.id)}
                        className="w-full rounded-xl border border-[var(--ns-border-solid)] bg-[var(--ns-bg-surface)] hover:border-[var(--ns-role-accent)] p-3 text-left flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-mono-tabular font-semibold" style={{ color: 'var(--ns-text-muted)' }}>
                            {c.ticket_id} · {c.ward_name}
                          </div>
                          <div className="text-sm font-bold truncate">{c.title}</div>
                        </div>
                        <span className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--ns-bg-elevated)] font-num text-xs font-bold">
                          <ThumbsUp className="w-3 h-3" />+{formatNumber(c.supporters_count)}
                        </span>
                      </button>
                    ))
                  )}
                </>
              )}

              {panelTab === 'notices' && (
                notices.length === 0 ? (
                  <EmptyState title="No city notices yet" />
                ) : (
                  notices.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => onNavigate('civic')}
                      className="w-full rounded-xl border border-[var(--ns-border-solid)] p-3 text-left space-y-1 hover:border-[var(--ns-role-accent)] cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase" style={{ color: 'var(--ns-role-accent)' }}>
                        <span>{n.kind}</span>
                        <span className="font-mono-tabular" style={{ color: 'var(--ns-text-muted)' }}>{n.last_verified_at}</span>
                      </div>
                      <div className="text-sm font-bold truncate">{n.title_en}</div>
                      <div className="text-xs truncate" style={{ color: 'var(--ns-text-muted)' }}>{n.summary_en}</div>
                    </button>
                  ))
                )
              )}

              {panelTab === 'leaders' && (
                topCitizens.length === 0 ? (
                  <EmptyState title="Leaderboard updating" icon={<Trophy className="w-5 h-5" />} />
                ) : (
                  topCitizens.map((row) => (
                    <div
                      key={row.id}
                      className="rounded-xl border border-[var(--ns-border-solid)] p-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <RankMedal rank={row.rank} />
                        <div className="min-w-0">
                          <div className="text-sm font-bold truncate">{row.full_name}</div>
                          <div className="text-xs truncate" style={{ color: 'var(--ns-text-muted)' }}>@{row.username}</div>
                        </div>
                      </div>
                      <span className="font-num text-base font-bold shrink-0" style={{ color: 'var(--ns-role-accent)' }}>
                        {formatNumber(row.points)} XP
                      </span>
                    </div>
                  ))
                )
              )}
            </div>
          )}

          <div className="pt-1 flex justify-end">
            <button
              type="button"
              onClick={() => onNavigate(panelTab === 'notices' ? 'civic' : panelTab === 'leaders' ? 'profile' : 'complaints')}
              style={{ color: 'var(--ns-role-accent)' }}
              className="text-xs font-bold inline-flex items-center gap-1 cursor-pointer hover:underline"
            >
              <span>{t('home.view_all')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
