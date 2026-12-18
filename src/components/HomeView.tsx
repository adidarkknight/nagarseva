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
  Search,
  ShieldAlert,
  Sun,
  ThumbsUp,
  Trophy,
  Wind,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Complaint, User, WeatherAqiData } from '../lib/types';
import { useI18n } from '../i18n';
import {
  CivicWheelMark,
  CountUpNumber,
  EmptyState,
  ErrorBanner,
  GameButton,
  LifecycleFlow,
  RankMedal,
  SkeletonList,
  SlaRingGauge,
  SpotlightCard,
} from './ui/GameUI';

export type AppTab = 'home' | 'complaints' | 'file' | 'water' | 'civic' | 'ops' | 'profile';

interface NoticeItem {
  id: string;
  kind: string;
  title_en: string;
  summary_en: string;
  last_verified_at: string;
}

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
  good: { bg: 'var(--success)', label: 'Good', tip: 'Air quality is clean for outdoor work.' },
  moderate: { bg: 'var(--warning)', label: 'Moderate', tip: 'Sensitive groups should limit long exertion.' },
  poor: { bg: 'var(--warning)', label: 'Poor', tip: 'Wear a mask near heavy traffic corridors.' },
  severe: { bg: 'var(--danger)', label: 'Severe', tip: 'Avoid outdoor exertion; keep windows closed.' },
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
  const [wxOverride, setWxOverride] = useState<'auto' | 'snow' | 'fire' | 'rain' | 'leaf'>('auto');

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
  const [trackCode, setTrackCode] = useState('');
  const [trackedInfo, setTrackedInfo] = useState<{ ticket_id: string; status: string; title: string } | null>(null);
  const [trackLoading, setTrackLoading] = useState(false);

  const handleQuickTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = trackCode.trim();
    if (!code) return;
    setTrackLoading(true);
    try {
      const r = await apiFetch<{ complaint: { ticket_id: string; status: string; title: string } }>(
        `/complaints/track/${encodeURIComponent(code)}`
      );
      setTrackedInfo(r.complaint);
    } catch {
      setTrackedInfo(null);
    } finally {
      setTrackLoading(false);
    }
  };

  const lifecycleStep = trackedInfo
    ? ['resolved', 'closed'].includes(trackedInfo.status)
      ? 3
      : ['in_progress', 'citizen_verification'].includes(trackedInfo.status)
        ? 2
        : trackedInfo.status === 'assigned'
          ? 1
          : 0
    : 2;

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
  const autoMood: 'snow' | 'fire' | 'rain' | 'leaf' = !weather
    ? 'leaf'
    : weather.temperatureC <= 18
      ? 'snow'
      : weather.temperatureC >= 34
        ? 'fire'
        : weather.rainChancePct >= 45
          ? 'rain'
          : 'leaf';
  const wxMood = wxOverride === 'auto' ? autoMood : wxOverride;
  const wxParticleClass =
    wxMood === 'snow'
      ? 'wx-particle-snow'
      : wxMood === 'fire'
        ? 'wx-particle-fire'
        : wxMood === 'rain'
          ? 'wx-particle-rain'
          : 'wx-particle-leaf';

  return (
    <div className="max-w-5xl mx-auto space-y-3.5 pb-16 lg:pb-4 animate-fade-up">
      {/* Greeting Row */}
      <section className="flex items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            style={{
              color: 'var(--accent)',
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--border)',
            }}
            className="w-9 h-9 rounded-lg border flex items-center justify-center shrink-0"
          >
            <CivicWheelMark size={20} />
          </span>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-semibold leading-tight truncate">
              {firstName ? `Welcome, ${firstName}` : t('app.name')}
            </h1>
            <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
              {weatherRegion} · Madhya Pradesh
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--success)' }}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold"
          >
            <span style={{ backgroundColor: 'var(--success)' }} className="w-2 h-2 rounded-full live-dot" />
            <span>Live</span>
          </span>
          <select
          value={weatherRegion}
          onChange={(e) => setWeatherRegion(e.target.value)}
          aria-label="City or Ward"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--border)',
            color: 'var(--text)',
          }}
          className="min-h-9 px-2.5 rounded-lg border text-xs font-medium cursor-pointer"
        >
          {WEATHER_REGIONS.map((r) => (
            <option key={r.label} value={r.label}>
              {r.label}
            </option>
          ))}
        </select>
        </div>
      </section>

      {/* Animated Complaint Lifecycle Flow + Quick Ticket Lookup */}
      <div className="stagger-1 space-y-2">
        <LifecycleFlow activeStep={lifecycleStep} />
        <form onSubmit={handleQuickTrack} className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={trackCode}
              onChange={(e) => setTrackCode(e.target.value)}
              placeholder="Track ticket ID (e.g. NS-IND-2612-A4F91B)"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
              className="w-full min-h-9 pl-8 pr-3 rounded-lg border text-xs font-mono-tabular"
            />
          </div>
          <button
            type="submit"
            disabled={trackLoading}
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
            className="min-h-9 px-3 rounded-lg border text-xs font-semibold cursor-pointer hover:border-[var(--accent)]"
          >
            {trackLoading ? t('common.loading') : 'Track'}
          </button>
        </form>
        {trackedInfo && (
          <div
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--accent)' }}
            className="rounded-lg border px-3 py-2 flex items-center justify-between gap-2 text-xs animate-fade-up"
          >
            <span className="font-semibold truncate">
              <span className="font-mono-tabular" style={{ color: 'var(--accent)' }}>{trackedInfo.ticket_id}</span> · {trackedInfo.title}
            </span>
            <span className="shrink-0 font-semibold uppercase" style={{ color: 'var(--success)' }}>
              {t(`status.${trackedInfo.status}`)}
            </span>
          </div>
        )}
      </div>

      {/* Main Calm 2-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
        {/* Left Column: Liquid-Glass Weather+AQI Card + 1 Primary CTA + 4 Secondary Tiles */}
        <div className="lg:col-span-6 space-y-3 stagger-2">
          <section className="relative rounded-xl bg-[#000080]/95 text-[#F8FAFC] liquid-glass overflow-hidden">
            <div className="h-1 w-full tricolor-bar relative z-10" aria-hidden="true" />
            {/* Seasonal / Weather Particle Layer */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
              {Array.from({ length: 12 }).map((_, i) => (
                <span
                  key={i}
                  className={wxParticleClass}
                  style={{
                    left: `${(i * 8.5 + 4) % 94}%`,
                    animationDelay: `${(i % 5) * 0.45}s`,
                  }}
                />
              ))}
            </div>
            {weatherLoading && !weather ? (
              <div className="p-4 space-y-3">
                <div className="h-8 w-1/2 rounded-lg bg-[#102B55] animate-pulse" />
                <div className="h-14 w-full rounded-lg bg-[#102B55] animate-pulse" />
              </div>
            ) : weather ? (
              <div className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-3xl font-semibold tabular-nums leading-none">
                      {weather.temperatureC}°C
                    </div>
                    <div className="text-xs text-[#C1CAD2] mt-1">
                      Feels like {weather.feelsLikeC}°C · {weather.source}
                    </div>
                  </div>
                  <div className="text-right space-y-1">
                    <span
                      style={{ backgroundColor: aqiInfo.bg }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold text-white"
                    >
                      <Wind className="w-3.5 h-3.5" />
                      <span className="tabular-nums">AQI {weather.aqi}</span>
                      <span>· {aqiInfo.label}</span>
                    </span>
                    <div className="text-[11px] text-[#C1CAD2] max-w-[210px] truncate">{aqiInfo.tip}</div>
                  </div>
                </div>

                {/* 5-Day Forecast Row */}
                <div className="grid grid-cols-5 gap-1.5 pt-1">
                  {(weather.forecast || []).slice(0, 5).map((d, idx) => (
                    <div
                      key={d.day}
                      className={`rounded-lg px-1.5 py-2 text-center border ${
                        idx === 0
                          ? 'bg-[#102B55] border-[#72B9F5]'
                          : 'bg-[#0C1836] border-white/10'
                      }`}
                    >
                      <div className="text-[11px] font-medium">{idx === 0 ? 'Today' : d.day}</div>
                      <div className="my-1 flex justify-center">
                        {d.rainPct >= 40 ? (
                          <CloudRain className="w-4 h-4 text-[#72B9F5]" />
                        ) : (
                          <Sun className="w-4 h-4 text-[#FFB13B]" />
                        )}
                      </div>
                      <div className="text-xs font-semibold tabular-nums">
                        {d.maxC}° <span className="text-[#858F99]">{d.minC}°</span>
                      </div>
                      <div className="mt-1 h-1 w-full rounded-full bg-white/15 overflow-hidden">
                        <div className="h-full bg-[#72B9F5]" style={{ width: `${Math.min(100, d.rainPct)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Details + Season Effect Cycler */}
                <div className="flex items-center justify-between pt-0.5 gap-2">
                  <button
                    type="button"
                    onClick={() => setWeatherDetails((v) => !v)}
                    className="text-xs font-medium text-[#72B9F5] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Details</span>
                    {weatherDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const order: Array<'auto' | 'snow' | 'fire' | 'rain' | 'leaf'> = ['auto', 'snow', 'fire', 'rain', 'leaf'];
                      setWxOverride((prev) => order[(order.indexOf(prev) + 1) % order.length]);
                    }}
                    className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-[#F8FAFC] hover:bg-white/20 cursor-pointer"
                  >
                    Effect: {wxOverride === 'auto' ? `Auto (${wxMood})` : wxMood}
                  </button>
                </div>
                {weatherDetails && (
                  <div className="text-xs tabular-nums text-[#D9EEFF] flex items-center gap-3 pt-1">
                    <span>Humidity {weather.humidityPct}%</span>
                    <span>Wind {weather.windKph} km/h</span>
                    <span>Rain {weather.rainChancePct}%</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-4 text-xs text-[#C1CAD2]">Weather offline — showing cached baseline</div>
            )}

            {warningText && (
              <div
                style={{ borderTop: '1px solid rgba(255,255,255,0.12)', color: '#FFE7AE' }}
                className="px-4 py-2 bg-[#241000]/80 flex items-center gap-2 text-xs font-medium"
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[#FFB13B]" />
                <span className="truncate">{warningText}</span>
              </div>
            )}
          </section>

          {/* 1 Primary CTA + 4 Liquid-Wave Secondary Tiles */}
          <div className="space-y-2.5">
            <GameButton
              variant="role"
              fullWidth
              icon={<PlusCircle className="w-4 h-4" />}
              onClick={() => onNavigate('file')}
            >
              {t('home.file_cta')}
            </GameButton>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <GameButton
                variant="outline"
                className="liquid-wave-card"
                icon={<Droplets className="w-4 h-4" />}
                onClick={() => onNavigate('water')}
              >
                {t('home.tanker_cta')}
              </GameButton>
              <GameButton
                variant="outline"
                className="liquid-wave-card"
                icon={<CheckCircle2 className="w-4 h-4" />}
                onClick={() => onNavigate('complaints')}
              >
                {t('nav.complaints')}
              </GameButton>
              <GameButton
                variant="outline"
                className="liquid-wave-card"
                icon={<Compass className="w-4 h-4" />}
                onClick={() => onNavigate('civic')}
              >
                {t('nav.civic')}
              </GameButton>
              <GameButton
                variant="sos"
                className="liquid-wave-card"
                icon={<ShieldAlert className="w-4 h-4" />}
                onClick={onOpenSos}
              >
                {t('topbar.sos')}
              </GameButton>
            </div>
          </div>
        </div>

        {/* Right Column: Tabbed Ward / City Notices / Top Citizens Panel */}
        <SpotlightCard className="lg:col-span-6 p-4 space-y-3 stagger-3">
          <div
            style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
            className="grid grid-cols-3 gap-1 p-1 rounded-lg border"
          >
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
                    ? { backgroundColor: 'var(--surface)', color: 'var(--text)' }
                    : { color: 'var(--text-muted)' }
                }
                className="min-h-8 rounded-md text-xs font-semibold cursor-pointer transition-colors"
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
                    <div className="space-y-2">
                      <div className="rounded-lg border p-2.5 flex items-center justify-between gap-3" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface-2)' }}>
                        <SlaRingGauge pct={publicStats.slaCompliancePct} label="City SLA Compliance" />
                        <span className="text-xs font-semibold tabular-nums" style={{ color: 'var(--text-muted)' }}>
                          <CountUpNumber value={publicStats.totals.total} /> total
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center">
                      <div
                        style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface-2)' }}
                        className="rounded-lg border py-1.5 px-2"
                      >
                        <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Pending</div>
                        <div className="text-lg font-semibold tabular-nums">
                          <CountUpNumber value={publicStats.totals.pending} />
                        </div>
                      </div>
                      <div
                        style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface-2)' }}
                        className="rounded-lg border py-1.5 px-2"
                      >
                        <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Ongoing</div>
                        <div className="text-lg font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>
                          <CountUpNumber value={publicStats.totals.ongoing} />
                        </div>
                      </div>
                      <div
                        style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface-2)' }}
                        className="rounded-lg border py-1.5 px-2"
                      >
                        <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Resolved</div>
                        <div className="text-lg font-semibold tabular-nums" style={{ color: 'var(--success)' }}>
                          <CountUpNumber value={publicStats.totals.resolved} />
                        </div>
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
                        style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface)' }}
                        className="w-full rounded-lg border p-3 text-left flex items-center justify-between gap-2 hover:border-[var(--accent)] cursor-pointer transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-mono-tabular font-medium" style={{ color: 'var(--text-muted)' }}>
                            {c.ticket_id} · {c.ward_name}
                          </div>
                          <div className="text-sm font-semibold truncate">{c.title}</div>
                        </div>
                        <span
                          style={{ backgroundColor: 'var(--surface-2)', color: 'var(--text)' }}
                          className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold tabular-nums"
                        >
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
                      style={{ borderColor: 'var(--border)' }}
                      className="w-full rounded-lg border p-3 text-left space-y-1 hover:border-[var(--accent)] cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase" style={{ color: 'var(--accent)' }}>
                        <span>{n.kind}</span>
                        <span className="font-mono-tabular" style={{ color: 'var(--text-muted)' }}>{n.last_verified_at}</span>
                      </div>
                      <div className="text-sm font-semibold truncate">{n.title_en}</div>
                      <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>{n.summary_en}</div>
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
                      style={{ borderColor: 'var(--border)' }}
                      className="rounded-lg border p-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <RankMedal rank={row.rank} />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">{row.full_name}</div>
                          <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>@{row.username}</div>
                        </div>
                      </div>
                      <span className="text-sm font-semibold tabular-nums shrink-0" style={{ color: 'var(--accent)' }}>
                        {formatNumber(row.points)} pts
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
              style={{ color: 'var(--accent)' }}
              className="text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:underline"
            >
              <span>{t('home.view_all')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </SpotlightCard>
      </div>

      {/* Compact Footer */}
      <footer
        style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
        className="pt-3 border-t flex flex-wrap items-center justify-between gap-2 text-xs px-1"
      >
        <div className="flex items-center gap-2">
          <span className="inline-block w-3 h-3 rounded-full tricolor-bar" aria-hidden="true" />
          <span className="font-semibold" style={{ color: 'var(--text)' }}>{t('app.name')}</span>
          <span>· {weatherRegion}</span>
        </div>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => onNavigate('complaints')} className="hover:underline cursor-pointer">
            {t('nav.complaints')}
          </button>
          <button type="button" onClick={() => onNavigate('water')} className="hover:underline cursor-pointer">
            {t('nav.water')}
          </button>
          <button type="button" onClick={() => onNavigate('civic')} className="hover:underline cursor-pointer">
            {t('nav.civic')}
          </button>
        </div>
      </footer>
    </div>
  );
};
