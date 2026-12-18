import React, { useCallback, useEffect, useState } from 'react';
import {
  Compass,
  Droplets,
  FilePlus2,
  Home,
  ListChecks,
  Mic,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldAlert,
  Smartphone,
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
import { CivicWheelMark } from './components/ui/GameUI';
import { playSosWarning, playTap, unlockAudio } from './lib/sound';

function readInitialDark(): boolean {
  try {
    return localStorage.getItem('nagarseva_theme') === 'dark';
  } catch {
    return false;
  }
}

function readInitialSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem('nagarseva_sidebar_collapsed') === '1';
  } catch {
    return false;
  }
}

function deriveRoleTheme(u: User | null, portal: 'citizen' | 'worker' | 'admin'): 'citizen' | 'worker' | 'admin' {
  if (!u) return portal;
  if (u.role === 'worker') return 'worker';
  if (['dept_officer', 'admin', 'super_admin'].includes(u.role)) return 'admin';
  return 'citizen';
}

const ShellInner: React.FC = () => {
  const { lang, setLang, t } = useI18n();
  const isOnline = useOnlineStatus();
  const { isInstallable, install } = usePWAInstall();

  const [dark, setDark] = useState<boolean>(readInitialDark);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readInitialSidebarCollapsed);
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [user, setUser] = useState<User | null>(null);
  const [authInfo, setAuthInfo] = useState<AuthInfo | null>(null);
  const [authPortal, setAuthPortal] = useState<'citizen' | 'worker' | 'admin'>('citizen');
  const [categories, setCategories] = useState<Category[]>([]);
  const [wards, setWards] = useState<Ward[]>([]);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [sosOpen, setSosOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [phoneFrame, setPhoneFrame] = useState(false);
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
    }, 3400);
  }, []);

  useEffect(() => {
    const onFirstTap = () => unlockAudio();
    window.addEventListener('pointerdown', onFirstTap, { once: true });
    return () => window.removeEventListener('pointerdown', onFirstTap);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem('nagarseva_theme', dark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [dark]);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('nagarseva_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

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

  const roleTheme = deriveRoleTheme(user, authPortal);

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

  // Phone bottom bar: 5 items in a row (Home, Complaints, + File centre, Water, Profile)
  const mobileTabs: Array<{ id: AppTab; key: string; icon: React.ComponentType<{ className?: string }>; isCenter?: boolean }> = [
    { id: 'home', key: 'nav.home', icon: Home },
    { id: 'complaints', key: 'nav.complaints', icon: ListChecks },
    { id: 'file', key: 'nav.file', icon: FilePlus2, isCenter: true },
    { id: 'water', key: 'nav.water', icon: Droplets },
    { id: 'profile', key: 'nav.profile', icon: UserIcon },
  ];

  return (
    <div
      data-role={roleTheme}
      className={
        phoneFrame
          ? 'h-[100dvh] w-full bg-[#11181C] flex items-center justify-center p-4 overflow-hidden'
          : 'h-[100dvh] w-full overflow-hidden'
      }
    >
      <div
        style={{ backgroundColor: 'var(--ns-bg-canvas)', color: 'var(--ns-text-primary)' }}
        className={`${
          phoneFrame
            ? 'w-[390px] h-[844px] max-h-full rounded-[2rem] border-4 border-[#2B3742] shadow-2xl relative'
            : 'h-[100dvh] w-full'
        } overflow-hidden flex flex-col`}
      >
        {/* Solid Role Accent Top Strip */}
        <div style={{ backgroundColor: 'var(--ns-role-accent)' }} className="h-1 w-full shrink-0" aria-hidden="true" />

        {/* Clean Header */}
        <header
          style={{
            backgroundColor: 'var(--ns-bg-surface)',
            borderBottom: '1px solid var(--ns-border-solid)',
          }}
          className="shrink-0 h-14 px-3 sm:px-5 flex items-center justify-between gap-2 z-20"
        >
          <div className="flex items-center gap-2 min-w-0">
            {!phoneFrame && (
              <button
                type="button"
                onClick={toggleSidebar}
                aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="hidden lg:inline-flex min-w-10 min-h-10 rounded-xl border border-[var(--ns-border-solid)] bg-[var(--ns-bg-elevated)] items-center justify-center cursor-pointer"
              >
                {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="flex items-center gap-2 min-w-0 min-h-11 cursor-pointer"
            >
              <span
                style={{ color: 'var(--ns-role-accent)' }}
                className="w-8 h-8 rounded-lg border border-[var(--ns-border-solid)] bg-[var(--ns-bg-elevated)] flex items-center justify-center shrink-0"
              >
                <CivicWheelMark size={22} />
              </span>
              <span className="text-base sm:text-lg font-bold tracking-tight truncate">
                {t('app.name')}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {!isOnline && (
              <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B] text-xs font-bold">
                <WifiOff className="w-3.5 h-3.5" />
                {t('topbar.offline')}
              </span>
            )}

            <button
              type="button"
              onClick={() => setPhoneFrame((v) => !v)}
              title={phoneFrame ? 'Desktop view' : 'Phone view (390x844)'}
              aria-label="Toggle Phone View"
              className="hidden lg:inline-flex min-w-10 min-h-10 px-2.5 rounded-xl border-2 border-[var(--ns-border-solid)] bg-[var(--ns-bg-elevated)] items-center gap-1.5 text-xs font-bold cursor-pointer"
            >
              {phoneFrame ? <Monitor className="w-4 h-4" /> : <Smartphone className="w-4 h-4" />}
              <span className="hidden xl:inline">{phoneFrame ? 'Desktop' : 'Phone'}</span>
            </button>

            <select
              aria-label={t('topbar.language')}
              value={lang}
              onChange={(e) => setLang(e.target.value as SupportedLang)}
              style={{
                backgroundColor: 'var(--ns-bg-elevated)',
                borderColor: 'var(--ns-border-solid)',
              }}
              className="min-h-10 px-2 rounded-xl border-2 text-xs font-bold cursor-pointer"
            >
              {LANG_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.native}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                playSosWarning();
                setSosOpen(true);
              }}
              className="min-h-10 px-3 rounded-xl bg-[#B3261E] border-b-4 border-[#66130E] active:translate-y-[2px] active:border-b-2 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>{t('topbar.sos')}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              aria-label={t('nav.profile')}
              style={{
                backgroundColor: 'var(--ns-bg-elevated)',
                borderColor: 'var(--ns-border-solid)',
              }}
              className="min-h-10 px-3 rounded-xl border-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserIcon className="w-4 h-4" style={{ color: 'var(--ns-role-accent)' }} />
              <span className="max-w-20 truncate hidden sm:inline">{user ? `@${user.username}` : t('topbar.signin')}</span>
            </button>
          </div>
        </header>

        {/* Main Workspace */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Collapsible Laptop Sidebar */}
          <aside
            style={{
              backgroundColor: 'var(--ns-bg-surface)',
              borderRight: '2px solid var(--ns-border-solid)',
            }}
            className={`${phoneFrame ? 'hidden' : 'hidden lg:flex'} ${
              sidebarCollapsed ? 'w-[74px]' : 'w-60'
            } shrink-0 flex-col justify-between p-3 transition-[width] duration-200`}
          >
            <nav className="space-y-1.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={sidebarCollapsed ? t(item.key) : undefined}
                    onClick={() => {
                      playTap();
                      setActiveTab(item.id);
                    }}
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--ns-role-accent)',
                            borderBottom: '4px solid var(--ns-role-accent-edge)',
                            color: 'var(--ns-role-accent-text)',
                          }
                        : undefined
                    }
                    className={`w-full min-h-11 ${
                      sidebarCollapsed ? 'justify-center px-0' : 'px-3.5 justify-start'
                    } rounded-xl text-sm font-bold flex items-center gap-3 cursor-pointer transition-colors ${
                      active ? '' : 'hover:bg-[var(--ns-bg-elevated)]'
                    }`}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    {!sidebarCollapsed && <span className="truncate">{t(item.key)}</span>}
                  </button>
                );
              })}
            </nav>

            {user && !sidebarCollapsed && (
              <div
                style={{
                  backgroundColor: 'var(--ns-bg-elevated)',
                  borderColor: 'var(--ns-border-solid)',
                }}
                className="rounded-xl border-2 p-3 text-xs space-y-0.5"
              >
                <div className="font-bold truncate">{user.full_name}</div>
                <div className="text-[11px] font-semibold" style={{ color: 'var(--ns-text-muted)' }}>
                  @{user.username} · {user.role}
                </div>
              </div>
            )}
          </aside>

          {/* Internal Scrollable Pane (100dvh app shell rule) */}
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
                  onAuthPortalChange={setAuthPortal}
                  initialSubTab={user ? 'profile' : 'auth'}
                />
              )}
            </ErrorBoundary>
          </main>
        </div>

        {/* Phone Bottom Bar: 5 items in a row with big centre + File button */}
        <nav
          style={{
            backgroundColor: 'var(--ns-bg-surface)',
            borderTop: '2px solid var(--ns-border-solid)',
          }}
          className={`${phoneFrame ? 'grid' : 'lg:hidden grid'} shrink-0 h-16 grid-cols-5 items-center px-1 z-20`}
        >
          {mobileTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            if (tab.isCenter) {
              return (
                <div key={tab.id} className="flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      playTap();
                      setActiveTab(tab.id);
                    }}
                    aria-label={t(tab.key)}
                    className="-mt-5 w-14 h-14 rounded-2xl bg-[#B45F06] border-b-4 border-[#6E3802] active:translate-y-[2px] active:border-b-2 text-white flex flex-col items-center justify-center shadow-md cursor-pointer"
                  >
                    <Icon className="w-6 h-6" />
                    <span className="text-[10px] font-bold leading-none mt-0.5">+ {t(tab.key)}</span>
                  </button>
                </div>
              );
            }
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  playTap();
                  setActiveTab(tab.id);
                }}
                style={active ? { color: 'var(--ns-role-accent)' } : { color: 'var(--ns-text-muted)' }}
                className="min-h-11 flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold cursor-pointer"
              >
                <Icon className="w-5 h-5" />
                <span className="truncate max-w-[64px]">{t(tab.key)}</span>
              </button>
            );
          })}
        </nav>

        {/* Floating AI Mic Orb (Closed by default, deep-blue & teal) */}
        <button
          type="button"
          onClick={() => setAiOpen(true)}
          aria-label={t('topbar.ai')}
          style={{
            background: 'linear-gradient(135deg, #0B5C8A 0%, #0E7C86 100%)',
            borderBottom: '4px solid #06383D',
            boxShadow: '0 4px 0 0 #05263A',
          }}
          className={`${
            phoneFrame ? 'absolute bottom-20 right-4' : 'fixed bottom-20 lg:bottom-5 right-4 lg:right-5'
          } z-30 w-13 h-13 rounded-full text-white flex items-center justify-center active:translate-y-[2px] cursor-pointer`}
        >
          <Mic className="w-6 h-6" />
        </button>

        {/* Toast */}
        {toast && (
          <div
            className={`${
              phoneFrame ? 'absolute bottom-20' : 'fixed bottom-20 lg:bottom-5'
            } left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-[#1D2B36] text-white border-2 border-white/20 text-xs font-bold shadow-lg max-w-[90vw] truncate animate-fade-up`}
          >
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
