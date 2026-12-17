import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  Building2,
  MapPin,
  MessageSquare,
  Navigation,
  Newspaper,
  Phone,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { User } from '../lib/types';
import { useI18n } from '../i18n';
import { LeafletMap } from './LeafletMap';

interface GlanceData {
  schemes: Array<{ id: string; title: string; topic: string; summary: string; eligibility: string; source_name: string; last_verified_at: string }>;
  news: Array<{ id: string; title: string; topic: string; summary: string; source_name: string; published_at: string }>;
  budget: Array<{ sector: string; sharePct: number; amountCr: number }>;
  taxDeadlines: Array<{ title: string; dueDate: string; note: string }>;
  dailyBriefing: string;
}

interface NearbyPlace {
  id: string;
  name: string;
  type: string;
  lat: number;
  lng: number;
  distanceMeters: number;
  openNow?: string;
  address: string;
}

interface PublicStats {
  totals: { total: number; pending: number; ongoing: number; resolved: number };
  byCategory: Array<{ category: string; total: number; resolved: number }>;
  byWard: Array<{ ward: string; total: number; resolved: number }>;
  slaCompliancePct: number;
  avgResolutionHours: number;
}

const CHART_COLORS = ['#0F3D5E', '#14B8A6', '#0284C7', '#D97706', '#64748B'];

export const CivicUtilitiesView: React.FC<{ user: User | null; onNotify: (msg: string) => void }> = ({
  user,
  onNotify,
}) => {
  const { t, setLang, formatNumber } = useI18n();
  const [subTab, setSubTab] = useState<'glance' | 'nearme' | 'transparency' | 'ivr'>('glance');

  const [glance, setGlance] = useState<GlanceData | null>(null);
  const [places, setPlaces] = useState<NearbyPlace[]>([]);
  const [placeType, setPlaceType] = useState('all');
  const [nearMeView, setNearMeView] = useState<'split' | 'list' | 'map'>('split');
  const [stats, setStats] = useState<PublicStats | null>(null);

  const [ivrPhone, setIvrPhone] = useState(user?.phone || '+919826011001');
  const [ivrPrompt, setIvrPrompt] = useState(
    'Welcome to NagarSeva Toll-Free 1800 Civic Desk. Press 1 Language, 2 File Complaint, 3 Track Ticket, 4 Order Water Tanker, 5 Emergency Numbers, 6 Ward Stats.'
  );
  const [ivrVoiceNote, setIvrVoiceNote] = useState('Main road water valve leaking near Rajwada');
  const [smsText, setSmsText] = useState('STATUS NS-IND-2612-A4F91B');
  const [logs, setLogs] = useState<{ calls: Array<Record<string, unknown>>; sms: Array<Record<string, unknown>> }>({
    calls: [],
    sms: [],
  });

  useEffect(() => {
    apiFetch<GlanceData>('/civic/glance').then(setGlance).catch(() => {});
    apiFetch<PublicStats>('/civic/stats/public').then(setStats).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) {
      setLogs({ calls: [], sms: [] });
      return;
    }
    apiFetch<{ calls: Array<Record<string, unknown>>; sms: Array<Record<string, unknown>> }>('/ivr/logs')
      .then(setLogs)
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    apiFetch<{ places: NearbyPlace[] }>(`/civic/near-me?type=${placeType}`)
      .then((r) => setPlaces(r.places))
      .catch(() => {});
  }, [placeType]);

  const sendDtmf = async (digit: string) => {
    try {
      const res = await apiFetch<{ prompt: string; lang: string; actionResult?: { updatedLang?: string } }>('/ivr/dtmf', {
        method: 'POST',
        body: JSON.stringify({ phone: ivrPhone, digit, voiceText: ivrVoiceNote }),
      });
      setIvrPrompt(res.prompt);
      if (res.actionResult?.updatedLang) {
        setLang(res.actionResult.updatedLang as Parameters<typeof setLang>[0]);
      }
      if (user) {
        const nextLogs = await apiFetch<{ calls: Array<Record<string, unknown>>; sms: Array<Record<string, unknown>> }>('/ivr/logs');
        setLogs(nextLogs);
      }
    } catch (e) {
      onNotify(e instanceof Error ? e.message : t('common.error_generic'));
    }
  };

  const sendSmsKeyword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ reply: string }>('/sms/inbound', {
        method: 'POST',
        body: JSON.stringify({ phone: ivrPhone, text: smsText }),
      });
      onNotify(res.reply);
      if (user) {
        const nextLogs = await apiFetch<{ calls: Array<Record<string, unknown>>; sms: Array<Record<string, unknown>> }>('/ivr/logs');
        setLogs(nextLogs);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : t('common.error_generic'));
    }
  };

  return (
    <div className="space-y-4 pb-6">
      <div className="surface-card p-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {(
            [
              { id: 'glance', key: 'civic.tab_glance', icon: Newspaper },
              { id: 'nearme', key: 'civic.tab_nearme', icon: MapPin },
              { id: 'transparency', key: 'civic.tab_transparency', icon: BarChart3 },
              { id: 'ivr', key: 'civic.tab_ivr', icon: Phone },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`min-h-10 px-3 rounded-xl text-xs font-semibold flex items-center gap-2 border cursor-pointer ${
                  subTab === tab.id
                    ? 'bg-[#0F3D5E] text-white border-[#0F3D5E]'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{t(tab.key)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* GLANCE & SCHEMES */}
      {subTab === 'glance' && glance && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-teal-200 dark:border-teal-900 bg-teal-50/70 dark:bg-teal-950/30 p-4 space-y-1">
            <div className="text-xs font-bold uppercase tracking-wider text-teal-800 dark:text-teal-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              {t('civic.briefing_title')}
            </div>
            <p className="text-sm">{glance.dailyBriefing}</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 space-y-3">
              {glance.schemes.map((s) => (
                <div key={s.id} className="surface-card p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="uppercase font-semibold">{s.topic}</span>
                    <span>
                      {s.source_name} · {t('civic.verified_at')} {s.last_verified_at}
                    </span>
                  </div>
                  <h3 className="font-bold text-base">{s.title}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300">{s.summary}</p>
                  <div className="text-xs text-slate-500">{s.eligibility}</div>
                </div>
              ))}
            </div>

            <div className="lg:col-span-5 space-y-4">
              <div className="surface-card p-4 space-y-3">
                <h3 className="text-sm font-bold">{t('civic.budget_title')}</h3>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={glance.budget} dataKey="sharePct" nameKey="sector" innerRadius={40} outerRadius={72}>
                        {glance.budget.map((_, idx) => (
                          <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-1 text-xs">
                  {glance.budget.map((b, idx) => (
                    <div key={b.sector} className="flex items-center justify-between">
                      <span className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }} />
                        {b.sector}
                      </span>
                      <span className="font-mono-tabular font-semibold">{b.sharePct}%</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="surface-card p-4 space-y-2">
                {glance.taxDeadlines.map((td) => (
                  <div key={td.title} className="text-xs border-b last:border-0 border-slate-100 dark:border-slate-800 pb-2 last:pb-0">
                    <div className="font-bold">{td.title}</div>
                    <div className="font-mono-tabular text-amber-600">{td.dueDate} · {td.note}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* WHAT'S NEAR ME */}
      {subTab === 'nearme' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {['all', 'water_atm', 'bus_stop', 'hospital', 'police', 'sanitation', 'shelter'].map((tp) => (
                <button
                  key={tp}
                  type="button"
                  onClick={() => setPlaceType(tp)}
                  className={`min-h-9 px-3 rounded-xl text-xs font-semibold capitalize border cursor-pointer ${
                    placeType === tp
                      ? 'bg-[#0F3D5E] text-white border-[#0F3D5E]'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                  }`}
                >
                  {tp.replace('_', ' ')}
                </button>
              ))}
            </div>
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-xs">
              {(['split', 'list', 'map'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setNearMeView(mode)}
                  className={`px-2.5 py-1.5 rounded-lg font-semibold capitalize cursor-pointer ${
                    nearMeView === mode ? 'bg-[#0F3D5E] text-white' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {nearMeView !== 'map' && (
              <div className={`${nearMeView === 'list' ? 'lg:col-span-12' : 'lg:col-span-5'} space-y-2 max-h-80 panel-scroll`}>
                {places.map((p) => (
                  <div key={p.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate">{p.name}</div>
                      <div className="text-xs text-slate-500">
                        {p.address} · <span className="font-mono-tabular">{p.distanceMeters}m</span>
                        {' · '}
                        <span>{p.openNow}</span>
                      </div>
                    </div>
                    <a
                      href={`https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=16/${p.lat}/${p.lng}`}
                      target="_blank"
                      rel="noreferrer"
                      className="shrink-0 min-h-9 px-3 rounded-xl bg-sky-600 text-white text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      {t('civic.navigate')}
                    </a>
                  </div>
                ))}
              </div>
            )}

            {nearMeView !== 'list' && (
              <div className={`${nearMeView === 'map' ? 'lg:col-span-12' : 'lg:col-span-7'} surface-card p-4`}>
                <LeafletMap
                  center={[22.7196, 75.8577]}
                  markers={places.map((p) => ({
                    id: p.id,
                    lat: p.lat,
                    lng: p.lng,
                    label: `${p.name} (${p.distanceMeters}m)`,
                    color: '#0284C7',
                  }))}
                  className="h-80 w-full rounded-xl"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* TRANSPARENCY */}
      {subTab === 'transparency' && stats && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-xs text-slate-500">{t('home.kpi_submitted')}</div>
              <div className="text-2xl font-bold tabular-nums">{formatNumber(stats.totals.total)}</div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-xs text-slate-500">{t('home.kpi_resolved')}</div>
              <div className="text-2xl font-bold tabular-nums text-emerald-600">{formatNumber(stats.totals.resolved)}</div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-xs text-slate-500">{t('home.kpi_sla')}</div>
              <div className="text-2xl font-bold tabular-nums text-teal-600">{stats.slaCompliancePct}%</div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-xs text-slate-500">Avg SLA</div>
              <div className="text-2xl font-bold tabular-nums">{stats.avgResolutionHours}h</div>
            </div>
          </div>

          <div className="surface-card p-4">
            <h3 className="text-sm font-bold mb-3 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-sky-600" />
              {t('complaints.title')}
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.byCategory.slice(0, 6)}>
                  <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="total" fill="#0F3D5E" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="resolved" fill="#14B8A6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* IVR & SMS SIMULATOR */}
      {subTab === 'ivr' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 surface-card p-4 space-y-3">
            <div className="text-sm font-bold">{t('civic.ivr_dial')}</div>
            <input
              type="text"
              value={ivrPhone}
              onChange={(e) => setIvrPhone(e.target.value)}
              className="w-full min-h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-tabular"
            />
            <div className="rounded-xl bg-slate-900 text-emerald-300 p-3 text-xs font-mono-tabular min-h-20">
              {ivrPrompt}
            </div>
            <input
              type="text"
              value={ivrVoiceNote}
              onChange={(e) => setIvrVoiceNote(e.target.value)}
              className="w-full min-h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <div className="grid grid-cols-3 gap-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => sendDtmf(d)}
                  className="min-h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-sky-50 font-mono-tabular font-bold text-base cursor-pointer"
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 space-y-4">
            <form onSubmit={sendSmsKeyword} className="surface-card p-4 space-y-3">
              <div className="text-sm font-bold flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-teal-600" />
                {t('civic.sms_send')}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={smsText}
                  onChange={(e) => setSmsText(e.target.value)}
                  className="flex-1 min-h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-tabular"
                />
                <button type="submit" className="min-h-10 px-4 rounded-xl bg-[#0F3D5E] text-white text-xs font-semibold cursor-pointer">
                  {t('ai.send')}
                </button>
              </div>
            </form>

            <div className="surface-card p-4 space-y-2 max-h-60 panel-scroll">
              {logs.sms.slice(0, 5).map((s, idx) => (
                <div key={idx} className="text-xs border-b border-slate-100 dark:border-slate-800 pb-1.5">
                  <span className="font-mono-tabular font-semibold">{String(s.direction)}</span> · {String(s.body)}
                </div>
              ))}
              {logs.calls.slice(0, 4).map((c, idx) => (
                <div key={idx} className="text-xs border-b border-slate-100 dark:border-slate-800 pb-1.5 text-sky-700 dark:text-sky-400">
                  IVR [{String(c.lang)} · #{String(c.dtmf_path)}]: {String(c.outcome)}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
