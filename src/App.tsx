import React, { useCallback, useEffect, useState } from 'react';
import {
  Compass,
  Download,
  Droplets,
  FilePlus2,
  Home,
  ListChecks,
  LogOut,
  Moon,
  ShieldAlert,
  Sparkles,
  Sun,
  User as UserIcon,
  WifiOff,
  Wrench,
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
import { OperationsConsole } from './components/OperationsConsole';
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
  const [toast, setToast] = useState<string | null>(null);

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

  const navItems: Array<{ id: AppTab; key: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', key: 'nav.home', icon: Home },
    { id: 'complaints', key: 'nav.complaints', icon: ListChecks },
    { id: 'file', key: 'nav.file', icon: FilePlus2 },
    { id: 'water', key: 'nav.water', icon: Droplets },
    { id: 'civic', key: 'nav.civic', icon: Compass },
    { id: 'ops', key: 'nav.ops', icon: Wrench },
    { id: 'profile', key: 'nav.profile', icon: UserIcon },
  ];

  const mobileTabs: Array<{ id: AppTab; key: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', key: 'nav.home', icon: Home },
    { id: 'complaints', key: 'nav.complaints', icon: ListChecks },
    { id: 'file', key: 'nav.file', icon: FilePlus2 },
    { id: 'water', key: 'nav.water', icon: Droplets },
    { id: 'profile', key: 'nav.profile', icon: UserIcon },
  ];

  return (
    <div className="h-[100dvh] w-full overflow-hidden flex flex-col bg-slate-50 dark:bg-[#090d16] text-slate-900 dark:text-slate-100">
      <div className="h-1 w-full shrink-0 tricolor-bar" aria-hidden="true" />
      {/* Compact Sticky Top Bar */}
      <header className="shrink-0 h-13 lg:h-14 border-b border-slate-200/90 dark:border-white/[0.08] bg-white/95 dark:bg-[#0f1624]/95 backdrop-blur-md px-3 sm:px-5 flex items-center justify-between gap-2 z-20">
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer"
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

          {isInstallable && (
            <button
              type="button"
              onClick={install}
              className="hidden sm:inline-flex min-h-9 px-2.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 text-xs font-semibold items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {t('topbar.install')}
            </button>
          )}

          <select
            aria-label={t('topbar.language')}
            value={lang}
            onChange={(e) => setLang(e.target.value as SupportedLang)}
            className="min-h-9 px-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#161f33] text-xs font-semibold cursor-pointer"
          >
            {LANG_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.native}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setDark((d) => !d)}
            aria-label={dark ? t('topbar.theme_light') : t('topbar.theme_dark')}
            className="min-w-9 min-h-9 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#161f33] flex items-center justify-center cursor-pointer transition-colors"
          >
            {dark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
          </button>

          <button
            type="button"
            onClick={() => setSosOpen(true)}
            className="min-h-9 px-2.5 sm:px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>{t('topbar.sos')}</span>
          </button>

          <button
            type="button"
            onClick={() => setAiOpen(true)}
            className="hidden sm:inline-flex min-h-9 px-3 rounded-xl bg-[#0F3D5E] hover:bg-[#134e78] text-white text-xs font-semibold items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-teal-300" />
            <span>{t('topbar.ai')}</span>
          </button>

          {user ? (
            <button
              type="button"
              onClick={handleSignOut}
              title={t('topbar.signout')}
              className="hidden sm:inline-flex min-h-9 px-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#161f33] text-xs font-semibold items-center gap-1.5 cursor-pointer"
            >
              <span className="max-w-24 truncate">@{user.username}</span>
              <LogOut className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className="hidden sm:inline-flex min-h-9 px-3 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold items-center cursor-pointer"
            >
              {t('topbar.signin')}
            </button>
          )}
        </div>
      </header>

      {/* Main Body Area (Sidebar + Internal Scroll Pane) */}
      <div className="flex-1 min-h-0 flex overflow-hidden civic-grid-backdrop">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex w-60 shrink-0 flex-col justify-between border-r border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0f1624] p-3">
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
                      ? 'bg-[#0F3D5E] text-white shadow-sm'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t(item.key)}</span>
                </button>
              );
            })}
          </nav>

          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#161f33] p-3 text-xs space-y-1">
            {user ? (
              <>
                <div className="font-bold truncate">{user.full_name}</div>
                <div className="font-mono-tabular text-slate-500 dark:text-slate-400">
                  @{user.username} · {user.role}
                </div>
                <div className="text-[11px] font-medium text-teal-700 dark:text-teal-400 truncate">
                  {t(`auth.level_${effectiveLevel}`)}
                </div>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('profile')}
                className="w-full min-h-9 rounded-lg bg-[#0F3D5E] hover:bg-[#134e78] text-white font-semibold cursor-pointer"
              >
                {t('auth.quick_demo')}
              </button>
            )}
          </div>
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

            {activeTab === 'ops' && (
              <OperationsConsole
                user={user}
                onRequireAuth={() => setActiveTab('profile')}
                onNotify={notify}
              />
            )}

            {activeTab === 'profile' && (
              <ProfileAndGamificationView
                user={user}
                authInfo={authInfo}
                onUserChange={handleUserChange}
                onNotify={notify}
                initialSubTab={user ? 'profile' : 'auth'}
              />
            )}
          </ErrorBoundary>
        </main>
      </div>

      {/* Mobile Bottom 5-Tab Navigation */}
      <nav className="lg:hidden shrink-0 h-16 border-t border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0f1624] grid grid-cols-5 z-20">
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

      {/* Mobile Floating AI Trigger */}
      <button
        type="button"
        onClick={() => setAiOpen(true)}
        aria-label={t('topbar.ai')}
        className="sm:hidden fixed bottom-20 right-4 z-30 w-12 h-12 rounded-2xl bg-[#0F3D5E] text-white shadow-lg flex items-center justify-center cursor-pointer"
      >
        <Sparkles className="w-5 h-5 text-teal-300" />
      </button>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 lg:bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold shadow-xl max-w-[90vw] truncate animate-fade-up">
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
  );
};

export default function App() {
  return (
    <I18nProvider>
      <ShellInner />
    </I18nProvider>
  );
}
