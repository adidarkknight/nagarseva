import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Command,
  Compass,
  Droplets,
  FilePlus2,
  Home,
  ListChecks,
  Monitor,
  ShieldAlert,
  Smartphone,
  Sparkles,
  User as UserIcon,
  WifiOff,
} from 'lucide-react';
import { I18nProvider, LANG_OPTIONS, type SupportedLang, useI18n } from './i18n';
import {
  apiFetch,
  getAuthToken,
  hasSessionHint,
  logoutSession,
  refreshAuthSession,
  setAuthToken,
  useOnlineStatus,
  usePWAInstall,
} from './lib/api';
import type { AuthInfo, Category, User, Ward } from './lib/types';
import { HomeView, type AppTab } from './components/HomeView';
import { ComplaintsView } from './components/ComplaintsView';
import { FileComplaintWizard } from './components/FileComplaintWizard';
import { WaterModule } from './components/WaterModule';
import { CivicUtilitiesView } from './components/CivicUtilitiesView';
import { ProfileAndGamificationView } from './components/ProfileAndGamificationView';
import { SosDrawer } from './components/SosDrawer';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';
import { ErrorBoundary } from './components/ui/ErrorBoundary';

function readInitialDark(): boolean {
  try {
    return localStorage.getItem('nagarseva_theme') === 'dark';
  } catch {
    return false;
  }
}

function deriveClientAuthLevel(u: User | null): number {
  if (!u) return 0;
  if (['suspended', 'deactivated', 'rejected'].includes(u.account_state)) return 0;
  if (u.account_state === 'pending_verification') return 1;
  switch (u.role) {
    case 'citizen':
      return 2;
    case 'worker':
      return 3;
    case 'dept_officer':
      return 4;
    case 'admin':
      return 5;
    case 'super_admin':
      return 6;
    default:
      return 0;
  }
}

const ShellInner: React.FC = () => {
  const { lang, setLang, t } = useI18n();
  const isOnline = useOnlineStatus();
  const { isInstallable, install } = usePWAInstall();

  const [dark, setDark] = useState<boolean>(readInitialDark);
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [user, setUser] = useState<User | null>(null);
  const [authInfo, setAuthInfo] = useState<AuthInfo | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [wards, setWards] = useState<Ward[]>([]);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [sosOpen, setSosOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [phoneFrame, setPhoneFrame] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [healthProbe, setHealthProbe] = useState<{ status: number; latencyMs: number; body: string } | null>(null);
  const [showSplash, setShowSplash] = useState(() => {
    try {
      if (sessionStorage.getItem('nagarseva_intro_seen') === '1') return false;
      sessionStorage.setItem('nagarseva_intro_seen', '1');
      return true;
    } catch {
      return false;
    }
  });
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!showSplash) return;
    const tmr = setTimeout(() => setShowSplash(false), 1200);
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowSplash(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => {
      clearTimeout(tmr);
      window.removeEventListener('keydown', onEsc);
    };
  }, [showSplash]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const openSystemStatus = useCallback(async () => {
    setStatusOpen(true);
    const t0 = performance.now();
    try {
      const r = await fetch('/health');
      const txt = await r.text();
      setHealthProbe({ status: r.status, latencyMs: Math.round(performance.now() - t0), body: txt });
    } catch {
      setHealthProbe({ status: 0, latencyMs: Math.round(performance.now() - t0), body: '{"status":"offline"}' });
    }
  }, []);

  const [complaintPrefill, setComplaintPrefill] = useState<{
    title?: string;
    description?: string;
    categoryCode?: string;
  } | null>(null);
  const [tankerPrefill, setTankerPrefill] = useState<{
    quantityLitres?: number;
    urgency?: 'normal' | 'urgent' | 'emergency';
  } | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3600);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem('nagarseva_theme', dark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [dark]);

  useEffect(() => {
    apiFetch<{ categories: Category[]; wards: Ward[] }>('/complaints/meta')
      .then((r) => {
        setCategories(r.categories);
        setWards(r.wards);
      })
      .catch(() => {});

    const restore = async () => {
      if (getAuthToken()) {
        try {
          const r = await apiFetch<{ user: User; auth?: AuthInfo }>('/auth/me');
          setUser(r.user);
          if (r.auth) setAuthInfo(r.auth);
          return;
        } catch {
          setAuthToken(null);
        }
      }
      if (hasSessionHint()) {
        const refreshed = await refreshAuthSession();
        if (refreshed) {
          setUser(refreshed.user);
          setAuthInfo(refreshed.auth);
        }
      }
    };
    restore();
  }, []);

  const handleUserChange = useCallback((nextUser: User | null, nextAuth?: AuthInfo | null) => {
    setUser(nextUser);
    if (!nextUser) {
      setAuthInfo(null);
      return;
    }
    if (nextAuth) {
      setAuthInfo(nextAuth);
      return;
    }
    apiFetch<AuthInfo>('/auth/permissions')
      .then(setAuthInfo)
      .catch(() => {});
  }, []);

  const handleSignOut = async () => {
    await logoutSession();
    setUser(null);
    setAuthInfo(null);
    setActiveTab('profile');
    notify(t('topbar.signout'));
  };

  const effectiveLevel = authInfo?.authLevel ?? deriveClientAuthLevel(user);

  const navItems: Array<{ id: AppTab; key: string; icon: React.ComponentType<{ className?: string }> }> =
    user?.role === 'worker'
      ? [
          { id: 'home', key: 'nav.home', icon: Home },
          { id: 'complaints', key: 'nav.complaints', icon: ListChecks },
          { id: 'water', key: 'nav.water', icon: Droplets },
          { id: 'profile', key: 'nav.profile', icon: UserIcon },
        ]
      : user && ['dept_officer', 'admin', 'super_admin'].includes(user.role)
        ? [
            { id: 'home', key: 'nav.home', icon: Home },
            { id: 'complaints', key: 'nav.complaints', icon: ListChecks },
            { id: 'water', key: 'nav.water', icon: Droplets },
            { id: 'civic', key: 'nav.civic', icon: Compass },
            { id: 'profile', key: 'nav.profile', icon: UserIcon },
          ]
        : [
            { id: 'home', key: 'nav.home', icon: Home },
            { id: 'complaints', key: 'nav.complaints', icon: ListChecks },
            { id: 'file', key: 'nav.file', icon: FilePlus2 },
            { id: 'water', key: 'nav.water', icon: Droplets },
            { id: 'civic', key: 'nav.civic', icon: Compass },
            { id: 'profile', key: 'nav.profile', icon: UserIcon },
          ];

  const mobileTabs: Array<{ id: AppTab; key: string; icon: React.ComponentType<{ className?: string }> }> =
    user?.role === 'worker'
      ? [
          { id: 'home', key: 'nav.home', icon: Home },
          { id: 'complaints', key: 'nav.complaints', icon: ListChecks },
          { id: 'water', key: 'nav.water', icon: Droplets },
          { id: 'profile', key: 'nav.profile', icon: UserIcon },
        ]
      : [
          { id: 'home', key: 'nav.home', icon: Home },
          { id: 'complaints', key: 'nav.complaints', icon: ListChecks },
          { id: 'file', key: 'nav.file', icon: FilePlus2 },
          { id: 'water', key: 'nav.water', icon: Droplets },
          { id: 'profile', key: 'nav.profile', icon: UserIcon },
        ];

  return (
    <div className={phoneFrame ? 'h-[100dvh] w-full bg-slate-900 flex items-center justify-center p-4 overflow-hidden' : 'h-[100dvh] w-full overflow-hidden'}>
      <div
        className={`${
          phoneFrame
            ? 'w-[390px] h-[844px] max-h-full rounded-[2.2rem] border-4 border-slate-700 shadow-2xl relative'
            : 'h-[100dvh] w-full'
        } overflow-hidden flex flex-col bg-slate-50 dark:bg-[#090d16] text-slate-900 dark:text-slate-100`}
      >
        <div className="h-1 w-full shrink-0 tricolor-bar" aria-hidden="true" />
        {/* Simplified Sticky Top Bar: Logo, Language, SOS, Profile (+ Phone Frame toggle on desktop) */}
        <header className="shrink-0 h-14 border-b border-slate-200/90 dark:border-white/[0.08] bg-white/95 dark:bg-[#0f1624]/95 backdrop-blur-md px-3 sm:px-5 flex items-center justify-between gap-2 z-20">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-2.5 min-w-0 min-h-11 cursor-pointer"
          >
            <img
              src="/src/assets/images/civic_emblem_seal_1797506914757.jpg"
              alt={t('app.name')}
              className="w-8 h-8 rounded-lg object-cover border border-slate-200 dark:border-white/10 shrink-0"
            />
            <div className="text-left min-w-0">
              <div className="text-sm sm:text-base font-bold tracking-tight leading-tight truncate">{t('app.name')}</div>
              <div className="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {t('app.tagline')}
              </div>
            </div>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {!isOnline && (
              <span className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-xs font-medium">
                <WifiOff className="w-3.5 h-3.5" />
                {t('topbar.offline')}
              </span>
            )}

            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              title="Command Palette (Ctrl+K)"
              aria-label="Command Palette"
              className="hidden sm:inline-flex min-h-11 px-2.5 rounded-xl border border-orange-200 dark:border-orange-900/50 bg-orange-50/70 dark:bg-[#2a140f] text-xs font-mono-tabular items-center gap-1 cursor-pointer"
            >
              <Command className="w-3.5 h-3.5 text-red-600 dark:text-orange-400" />
              <span>K</span>
            </button>

            <button
              type="button"
              onClick={openSystemStatus}
              title="System Status (/health)"
              aria-label="System Status"
              className="hidden md:inline-flex min-w-11 min-h-11 rounded-xl border border-orange-200 dark:border-orange-900/50 bg-orange-50/70 dark:bg-[#2a140f] items-center justify-center cursor-pointer"
            >
              <Activity className="w-4 h-4 text-orange-600 dark:text-orange-400" />
            </button>

            <button
              type="button"
              onClick={() => setPhoneFrame((v) => !v)}
              title={phoneFrame ? 'Exit Phone Frame' : 'View in Phone Frame (390x844)'}
              aria-label="Toggle Phone Frame"
              className="hidden lg:inline-flex min-w-11 min-h-11 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#161f33] items-center justify-center cursor-pointer"
            >
              {phoneFrame ? <Monitor className="w-4 h-4 text-sky-600" /> : <Smartphone className="w-4 h-4 text-slate-600 dark:text-slate-300" />}
            </button>

            <select
              aria-label={t('topbar.language')}
              value={lang}
              onChange={(e) => setLang(e.target.value as SupportedLang)}
              className="min-h-11 px-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#161f33] text-xs font-semibold cursor-pointer"
            >
              {LANG_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.native}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setSosOpen(true)}
              className="min-h-11 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>{t('topbar.sos')}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              aria-label={t('nav.profile')}
              className="min-h-11 px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#161f33] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserIcon className="w-4 h-4 text-[#0F3D5E] dark:text-teal-400" />
              <span className="max-w-20 truncate hidden sm:inline">{user ? `@${user.username}` : t('topbar.signin')}</span>
            </button>
          </div>
        </header>

        {/* Main Body Area (Sidebar + Internal Scroll Pane) */}
        <div className="flex-1 min-h-0 flex overflow-hidden civic-grid-backdrop">
          {/* Desktop Sidebar (hidden in Phone Frame mode) */}
          <aside className={`${phoneFrame ? 'hidden' : 'hidden lg:flex'} w-60 shrink-0 flex-col justify-between border-r border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0f1624] p-3`}>
            <nav className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`w-full min-h-11 px-3.5 rounded-xl text-sm font-semibold flex items-center gap-3 transition-colors cursor-pointer ${
                      active
                        ? 'bg-gradient-to-r from-red-600 to-orange-500 text-white shadow-sm'
                        : 'text-slate-700 dark:text-orange-100 hover:bg-orange-50 dark:hover:bg-white/[0.05]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{t(item.key)}</span>
                  </button>
                );
              })}
            </nav>

            {user && (
              <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#161f33] p-3 text-xs space-y-1">
                <div className="font-bold truncate">{user.full_name}</div>
                <div className="font-mono-tabular text-slate-500 dark:text-slate-400">
                  @{user.username} · {user.role}
                </div>
                <div className="text-[11px] font-medium text-teal-700 dark:text-teal-400 truncate">
                  {t(`auth.level_${effectiveLevel}`)}
                </div>
              </div>
            )}
          </aside>

        {/* Internal Scrollable Workspace */}
        <main className="flex-1 min-w-0 panel-scroll p-3 sm:p-5">
          <ErrorBoundary
            fallbackTitle={t('common.error_generic')}
            retryLabel={t('common.retry')}
            onReset={() => setActiveTab('home')}
          >
            {activeTab === 'home' && (
              <HomeView
                user={user}
                onNavigate={setActiveTab}
                onOpenTicket={(id) => {
                  setSelectedTicketId(id);
                  setActiveTab('complaints');
                }}
                onOpenAi={() => setAiOpen(true)}
                onOpenSos={() => setSosOpen(true)}
                onNotify={notify}
              />
            )}

            {activeTab === 'complaints' && (
              <ComplaintsView
                user={user}
                categories={categories}
                wards={wards}
                selectedTicketId={selectedTicketId}
                onSelectTicket={setSelectedTicketId}
                onNotify={notify}
                onRequireAuth={() => setActiveTab('profile')}
              />
            )}

            {activeTab === 'file' && (
              <FileComplaintWizard
                user={user}
                categories={categories}
                prefillDraft={complaintPrefill}
                onFiled={(id) => {
                  setComplaintPrefill(null);
                  setSelectedTicketId(id);
                  setActiveTab('complaints');
                }}
                onRequireAuth={() => setActiveTab('profile')}
                onNotify={notify}
              />
            )}

            {activeTab === 'water' && (
              <WaterModule
                user={user}
                prefillTanker={tankerPrefill}
                onRequireAuth={() => setActiveTab('profile')}
                onNotify={notify}
              />
            )}

            {activeTab === 'civic' && <CivicUtilitiesView user={user} onNotify={notify} />}

            {activeTab === 'profile' && (
              <ProfileAndGamificationView
                user={user}
                authInfo={authInfo}
                onUserChange={handleUserChange}
                onSignOut={handleSignOut}
                dark={dark}
                onToggleDark={() => setDark((d) => !d)}
                isInstallable={isInstallable}
                onInstall={install}
                onNavigate={(tab) => setActiveTab(tab)}
                onNotify={notify}
                initialSubTab={user ? 'profile' : 'auth'}
              />
            )}
          </ErrorBoundary>
        </main>
      </div>

      {/* Mobile Bottom Navigation (also visible in Phone Frame mode) */}
      <nav className={`${phoneFrame ? 'grid' : 'lg:hidden grid'} shrink-0 h-16 border-t border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0f1624] ${mobileTabs.length === 4 ? 'grid-cols-4' : 'grid-cols-5'} z-20`}>
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-11 flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
                active ? 'text-[#0F3D5E] dark:text-teal-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-[68px]">{t(tab.key)}</span>
            </button>
          );
        })}
      </nav>

      {/* Floating AI Assistant Trigger */}
      <button
        type="button"
        onClick={() => setAiOpen(true)}
        aria-label={t('topbar.ai')}
        className={`${phoneFrame ? 'absolute bottom-20 right-4' : 'fixed bottom-20 lg:bottom-5 right-4 lg:right-5'} z-30 min-w-12 h-12 px-3.5 rounded-2xl bg-gradient-to-r from-red-600 to-orange-500 hover:from-red-500 hover:to-orange-400 text-white shadow-lg inline-flex items-center gap-1.5 cursor-pointer`}
      >
        <Sparkles className="w-5 h-5 text-amber-200" />
        <span className="hidden lg:inline text-xs font-semibold">{t('topbar.ai')}</span>
      </button>

      {/* Animated Boot Intro Splash (skippable on click or ESC) */}
      {showSplash && (
        <div
          onClick={() => setShowSplash(false)}
          className="fixed inset-0 z-[60] bg-[#1a0a05] text-white flex flex-col items-center justify-center p-6 cursor-pointer"
        >
          <div className="max-w-sm w-full space-y-4 text-center">
            <div className="font-mono-tabular text-xs uppercase tracking-widest text-orange-400">
              NagarSeva // Smart City Engine
            </div>
            <div className="text-2xl font-bold tracking-tight">Report. Track. Resolved with proof.</div>
            <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
              <div className="h-full w-full tricolor-bar animate-pulse" />
            </div>
            <div className="text-[11px] text-orange-200/70">Click or press ESC to continue</div>
          </div>
        </div>
      )}

      {/* Command Palette (Ctrl+K / Cmd+K) */}
      {cmdOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-start justify-center pt-20 p-4" onClick={() => setCmdOpen(false)}>
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#1d0e0a] border border-orange-200 dark:border-orange-900/60 p-4 space-y-3 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="text-xs font-mono-tabular uppercase tracking-wider text-red-600 dark:text-orange-400">
              SYS // QUICK COMMANDS (Ctrl+K)
            </div>
            <div className="grid grid-cols-2 gap-2">
              {navItems.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(it.id);
                    setCmdOpen(false);
                  }}
                  className="min-h-10 px-3 rounded-xl border border-orange-200 dark:border-orange-900/40 text-left text-xs font-semibold hover:bg-orange-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  {t(it.key)}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setCmdOpen(false);
                  setAiOpen(true);
                }}
                className="min-h-10 px-3 rounded-xl bg-gradient-to-r from-red-600 to-orange-500 text-white text-left text-xs font-semibold cursor-pointer"
              >
                {t('topbar.ai')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCmdOpen(false);
                  openSystemStatus();
                }}
                className="min-h-10 px-3 rounded-xl border border-orange-200 dark:border-orange-900/40 text-left text-xs font-semibold cursor-pointer"
              >
                System Status (/health)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Terminal-Style API Health Status Modal */}
      {statusOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4" onClick={() => setStatusOpen(false)}>
          <div className="w-full max-w-md rounded-2xl bg-slate-950 text-orange-200 border border-orange-500/40 p-4 space-y-3 font-mono-tabular text-xs shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between text-orange-400 font-bold">
              <span>API // HEALTH PROBE</span>
              <button type="button" onClick={() => setStatusOpen(false)} className="px-2 py-1 rounded bg-white/10 text-white cursor-pointer">Close</button>
            </div>
            <div className="rounded-xl bg-black/50 p-3 space-y-1">
              <div>GET /health → HTTP {healthProbe?.status ?? '...'} ({healthProbe?.latencyMs ?? 0}ms)</div>
              <pre className="whitespace-pre-wrap text-emerald-300">{healthProbe?.body || 'Checking...'}</pre>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className={`${phoneFrame ? 'absolute bottom-20' : 'fixed bottom-20 lg:bottom-5'} left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold shadow-xl max-w-[90vw] truncate animate-fade-up`}>
          {toast}
        </div>
      )}

      <SosDrawer open={sosOpen} onClose={() => setSosOpen(false)} onNotify={notify} />
      <AiAssistantDrawer
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        onConfirmComplaintDraft={(draft) => {
          setComplaintPrefill(draft);
          setActiveTab('file');
        }}
        onConfirmTankerDraft={(draft) => {
          setTankerPrefill(draft);
          setActiveTab('water');
        }}
      />
      </div>
    </div>
  );
};

export default function App() {
  return (
    <I18nProvider>
      <ShellInner />
    </I18nProvider>
  );
}
