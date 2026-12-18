import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Compass,
  Droplets,
  PlusCircle,
  ShieldAlert,
  ThermometerSun,
  Wind,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Complaint, User, WeatherAqiData } from '../lib/types';
import { useI18n } from '../i18n';
import { EmptyState, ErrorBanner, GameButton, SkeletonList } from './ui/GameUI';

export type AppTab = 'home' | 'complaints' | 'file' | 'water' | 'civic' | 'ops' | 'profile';

interface HomeViewProps {
  user: User | null;
  onNavigate: (tab: AppTab) => void;
  onOpenTicket: (id: string) => void;
  onOpenSos: () => void;
  onNotify?: (msg: string) => void;
}

const WEATHER_REGIONS: Array<{ label: string; city: string; lat: number; lng: number }> = [
  { label: 'Indore Central', city: 'Indore', lat: 22.7196, lng: 75.8577 },
  { label: 'Bhagirathpura (Ward 4)', city: 'Indore - Bhagirathpura', lat: 22.7435, lng: 75.8572 },
  { label: 'Vijay Nagar (Ward 3)', city: 'Indore - Vijay Nagar', lat: 22.7524, lng: 75.8955 },
  { label: 'Bhopal', city: 'Bhopal', lat: 23.2599, lng: 77.4126 },
  { label: 'Ujjain', city: 'Ujjain', lat: 23.1765, lng: 75.7885 },
];

export const HomeView: React.FC<HomeViewProps> = ({
  user,
  onNavigate,
  onOpenTicket,
  onOpenSos,
}) => {
  const { t, formatNumber } = useI18n();
  const [weather, setWeather] = useState<WeatherAqiData | null>(null);
  const [weatherRegion, setWeatherRegion] = useState('Indore Central');
  const [myOpen, setMyOpen] = useState<Complaint[]>([]);
  const [loadingOpen, setLoadingOpen] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);

  useEffect(() => {
    const reg = WEATHER_REGIONS.find((r) => r.label === weatherRegion) || WEATHER_REGIONS[0];
    apiFetch<{ weather: WeatherAqiData }>(
      `/civic/weather?lat=${reg.lat}&lng=${reg.lng}&city=${encodeURIComponent(reg.city)}`
    )
      .then((r) => setWeather(r.weather))
      .catch(() => {});
  }, [weatherRegion]);

  const loadMyOpen = useCallback(() => {
    if (!user) {
      setMyOpen([]);
      setOpenError(null);
      return;
    }
    setLoadingOpen(true);
    setOpenError(null);
    apiFetch<{ items: Complaint[] }>('/complaints?mine=1&limit=10')
      .then((r) => {
        const openOnly = r.items.filter((c) => !['resolved', 'closed'].includes(c.status)).slice(0, 3);
        setMyOpen(openOnly);
      })
      .catch((e) => setOpenError(e instanceof Error ? e.message : t('common.error_generic')))
      .finally(() => setLoadingOpen(false));
  }, [user, t]);

  useEffect(() => {
    loadMyOpen();
  }, [loadMyOpen]);

  const firstName = user?.full_name?.split(' ')[0] || '';

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-20 lg:pb-6 animate-fade-up">
      {/* Short Greeting + Main CTA */}
      <section className="surface-card p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-bold leading-tight truncate">
              {firstName ? `${t('app.name')} · ${firstName}` : t('app.name')}
            </h1>
            <p className="text-xs sm:text-sm font-medium truncate" style={{ color: 'var(--ns-text-muted)' }}>
              {t('home.hero_title')}
            </p>
          </div>
          {user && (
            <span
              style={{
                backgroundColor: 'var(--ns-role-accent-soft)',
                color: 'var(--ns-role-accent)',
                borderColor: 'var(--ns-role-accent)',
              }}
              className="shrink-0 px-2.5 py-1 rounded-lg border-2 text-xs font-bold uppercase font-display"
            >
              {user.role}
            </span>
          )}
        </div>

        <GameButton
          variant="report"
          fullWidth
          icon={<PlusCircle className="w-5 h-5" />}
          onClick={() => onNavigate('file')}
          className="text-base"
        >
          {t('home.file_cta')}
        </GameButton>
      </section>

      {/* 4 Semantic Quick Tiles */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <GameButton
          variant="water"
          icon={<Droplets className="w-4 h-4" />}
          onClick={() => onNavigate('water')}
        >
          {t('home.tanker_cta')}
        </GameButton>
        <GameButton
          variant="track"
          icon={<CheckCircle2 className="w-4 h-4" />}
          onClick={() => onNavigate('complaints')}
        >
          {t('nav.complaints')}
        </GameButton>
        <GameButton
          variant="near"
          icon={<Compass className="w-4 h-4" />}
          onClick={() => onNavigate('civic')}
        >
          {t('nav.civic')}
        </GameButton>
        <GameButton
          variant="sos"
          icon={<ShieldAlert className="w-4 h-4" />}
          onClick={onOpenSos}
        >
          {t('topbar.sos')}
        </GameButton>
      </section>

      {/* Compact Weather & AQI Strip */}
      <section className="surface-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] border-2 border-[#F59E0B] text-[#92400E] flex items-center justify-center shrink-0">
            <ThermometerSun className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <span className="font-display text-2xl font-bold leading-none">
                {weather ? `${weather.temperatureC}°C` : '--°C'}
              </span>
              <span className="text-xs font-bold inline-flex items-center gap-1 text-[#D97706]">
                <Wind className="w-3.5 h-3.5" />
                {t('home.aqi_label')} {weather ? weather.aqi : '--'}
              </span>
            </div>
            <div className="text-[11px] font-medium truncate" style={{ color: 'var(--ns-text-muted)' }}>
              {weather ? `${t('home.humidity')} ${weather.humidityPct}% · ${weather.aqiCategory}` : t('common.loading')}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {weather?.alerts?.[0] && (
            <span className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B] text-[11px] font-bold max-w-56 truncate">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{weather.alerts[0]}</span>
            </span>
          )}
          <select
            value={weatherRegion}
            onChange={(e) => setWeatherRegion(e.target.value)}
            aria-label="City or Ward"
            style={{
              backgroundColor: 'var(--ns-bg-elevated)',
              borderColor: 'var(--ns-border-solid)',
            }}
            className="min-h-9 px-2.5 rounded-lg border-2 text-xs font-bold cursor-pointer"
          >
            {WEATHER_REGIONS.map((r) => (
              <option key={r.label} value={r.label}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* My Open Complaints (max 3) */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="font-display text-lg font-bold">{t('home.recent_title')}</h2>
          <button
            type="button"
            onClick={() => onNavigate('complaints')}
            style={{ color: 'var(--ns-role-accent)' }}
            className="text-xs font-bold inline-flex items-center gap-1 cursor-pointer hover:underline"
          >
            {t('home.view_all')}
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {!user ? (
          <EmptyState
            title={t('topbar.signin')}
            actionLabel={t('topbar.signin')}
            onAction={() => onNavigate('profile')}
          />
        ) : loadingOpen ? (
          <SkeletonList rows={3} />
        ) : openError ? (
          <ErrorBanner message={openError} retryLabel={t('common.retry')} onRetry={loadMyOpen} />
        ) : myOpen.length === 0 ? (
          <EmptyState
            title={t('complaints.empty')}
            actionLabel={t('home.file_cta')}
            onAction={() => onNavigate('file')}
          />
        ) : (
          <div className="space-y-2">
            {myOpen.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onOpenTicket(c.id)}
                className="surface-card surface-interactive w-full p-3.5 text-left flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 text-xs font-bold" style={{ color: 'var(--ns-text-muted)' }}>
                    <span className="font-mono-tabular" style={{ color: 'var(--ns-role-accent)' }}>
                      {c.ticket_id}
                    </span>
                    <span>·</span>
                    <span className="truncate">{c.ward_name}</span>
                  </div>
                  <div className="text-sm font-bold truncate">{c.title}</div>
                </div>
                <span
                  style={{
                    backgroundColor: 'var(--ns-bg-elevated)',
                    borderColor: 'var(--ns-border-solid)',
                  }}
                  className="shrink-0 px-2.5 py-1 rounded-lg border-2 text-xs font-bold font-display uppercase"
                >
                  {t(`status.${c.status}`)} · {formatNumber(c.priority_score)}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
