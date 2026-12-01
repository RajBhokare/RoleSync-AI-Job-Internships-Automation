import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  Briefcase,
  ChevronUp,
  Kanban,
  Keyboard,
  LogOut,
  Mail,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  Search,
  Settings,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import { AnalyticsView } from './components/AnalyticsView';
import { ApplicationDetailDrawer } from './components/ApplicationDetailDrawer';
import { ApplicationsTrackerView } from './components/ApplicationsTrackerView';
import { AuthScreen } from './components/AuthScreen';
import { AutoApplyQueueView } from './components/AutoApplyQueueView';
import { CareerInboxView } from './components/CareerInboxView';
import { CommandPalette, type NavTab } from './components/CommandPalette';
import { KpiSummaryBar } from './components/KpiSummaryBar';
import { LandingPage } from './components/LandingPage';
import { OnboardingWizard } from './components/OnboardingWizard';
import { SettingsProfileView } from './components/SettingsProfileView';
import { ShortcutsModal } from './components/ShortcutsModal';
import { UrgentDeadlineBanner } from './components/UrgentDeadlineBanner';
import { BrandLogo } from './components/ui/BrandLogo';
import { apiFetch, clearAuthToken, getAuthToken, setAuthToken } from './lib/api';
import { LiveFeed } from './pages/LiveFeed';
import type {
  ApplicationKpis,
  ApplicationRecord,
  FilteredEmail,
  User,
  UserProfile,
} from './types';

const THEME_KEY = 'rolesync_theme';

const EMPTY_KPIS: ApplicationKpis = {
  newEligibleToday: 0,
  autoApplied: 0,
  submitted: 0,
  underReviewAssessment: 0,
  approvedOffers: 0,
  rejected: 0,
  queued: 0,
  totalActive: 0,
  autoApplyPaused: false,
};

interface ToastState {
  message: string;
  tone: 'success' | 'error' | 'info';
  undo?: { label: string; onClick: () => Promise<void> };
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [applications, setApplications] = useState<ApplicationRecord[]>([]);
  const [kpis, setKpis] = useState<ApplicationKpis>(EMPTY_KPIS);
  const [urgentDeadlines, setUrgentDeadlines] = useState<FilteredEmail[]>([]);
  const [booting, setBooting] = useState(true);

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' ? 'light' : 'dark';
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [userPopoverOpen, setUserPopoverOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [unauthView, setUnauthView] = useState<'landing' | 'auth'>(() =>
    window.location.pathname.startsWith('/auth') || window.location.pathname.startsWith('/app')
      ? 'auth'
      : 'landing'
  );
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');
  const [demoBusy, setDemoBusy] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    const seg = window.location.pathname.replace(/^\/app\/?/, '').split('/')[0] as NavTab;
    return ['feed', 'queue', 'tracker', 'inbox', 'analytics', 'settings'].includes(seg)
      ? seg
      : 'feed';
  });
  const [trackerStatusFilter, setTrackerStatusFilter] = useState('All');
  const [selectedApplicationId, setSelectedApplicationId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [runningScan, setRunningScan] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === '?' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const showToast = useCallback(
    (
      message: string,
      tone: 'success' | 'error' | 'info' = 'info',
      undo?: { label: string; onClick: () => Promise<void> }
    ) => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      setToast({ message, tone, undo });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 5000);
    },
    []
  );

  const loadWorkspace = useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      setUser(null);
      setProfile(null);
      setBooting(false);
      return;
    }

    try {
      const me = await apiFetch<{
        user: User;
        profile: UserProfile;
      }>('/api/auth/me');
      setUser(me.user);
      setProfile(me.profile);

      if (me.user.onboarding_completed) {
        const [appsRes, deadlinesRes] = await Promise.all([
          apiFetch<{
            applications: ApplicationRecord[];
            kpis: ApplicationKpis;
          }>('/api/applications'),
          apiFetch<{ deadlines: FilteredEmail[] }>('/api/gmail/urgent-deadlines').catch(() => ({
            deadlines: [],
          })),
        ]);
        setApplications(appsRes.applications);
        setKpis(appsRes.kpis);
        setUrgentDeadlines(deadlinesRes.deadlines || []);
      }
    } catch {
      clearAuthToken();
      setUser(null);
      setProfile(null);
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthToken = params.get('token');
    const urlTab = params.get('tab') as NavTab | null;
    if (oauthToken) {
      setAuthToken(oauthToken);
      window.history.replaceState({}, '', `/app/${urlTab || 'feed'}`);
    }
    if (urlTab && ['feed', 'queue', 'tracker', 'inbox', 'analytics', 'settings'].includes(urlTab)) {
      setActiveTab(urlTab);
    }
    void loadWorkspace();

    const onPopState = () => {
      const seg = window.location.pathname.replace(/^\/app\/?/, '').split('/')[0] as NavTab;
      if (['feed', 'queue', 'tracker', 'inbox', 'analytics', 'settings'].includes(seg)) {
        setActiveTab(seg);
      } else if (window.location.pathname.startsWith('/auth')) {
        setUnauthView('auth');
      } else {
        setUnauthView('landing');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [loadWorkspace]);

  const navigateTab = useCallback((tab: NavTab) => {
    setActiveTab(tab);
    const targetPath = `/app/${tab}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  }, []);

  const handleLogout = () => {
    clearAuthToken();
    setUser(null);
    setProfile(null);
    setApplications([]);
    setKpis(EMPTY_KPIS);
    setUserPopoverOpen(false);
    setUnauthView('landing');
    window.history.pushState({}, '', '/');
  };

  const handleQuickPauseToggle = async () => {
    if (!profile) return;
    const res = await apiFetch<{ profile: UserProfile }>('/api/profile/automation', {
      method: 'PATCH',
      body: JSON.stringify({ auto_apply_paused: !profile.auto_apply_paused }),
    });
    setProfile(res.profile);
    showToast(
      res.profile.auto_apply_paused ? 'Automation engine paused.' : 'Automation engine resumed.',
      'info'
    );
  };

  const handleEngineModeSwitch = async (mode: 'auto_apply' | 'queue_approval' | 'paused') => {
    if (!profile) return;
    if (mode === 'paused') {
      if (profile.auto_apply_paused) return;
      const res = await apiFetch<{ profile: UserProfile }>('/api/profile/automation', {
        method: 'PATCH',
        body: JSON.stringify({ auto_apply_paused: true }),
      });
      setProfile(res.profile);
      showToast('Automation engine switched Off (Paused).', 'info');
      return;
    }

    if (profile.automation_mode === mode && !profile.auto_apply_paused) return;
    const res = await apiFetch<{ profile: UserProfile }>('/api/profile/automation', {
      method: 'PATCH',
      body: JSON.stringify({ automation_mode: mode, auto_apply_paused: false }),
    });
    setProfile(res.profile);
    showToast(
      mode === 'auto_apply'
        ? `Switched to Auto mode (≥${res.profile.auto_apply_threshold}% match).`
        : 'Switched to Queue Review mode.',
      'info'
    );
  };

  const handleRunScan = async () => {
    setRunningScan(true);
    try {
      const [syncRes, autoRes] = await Promise.all([
        apiFetch<{ syncSummary: { newInserted: number } }>('/api/jobs/sync', { method: 'POST' }),
        apiFetch<{
          summary: { autoAppliedCount: number; queuedCount: number; skippedDuplicates: number };
        }>('/api/applications/run-auto-apply', { method: 'POST' }),
      ]);
      await loadWorkspace();
      showToast(
        `Scan complete: ${syncRes.syncSummary.newInserted} new jobs, ${autoRes.summary.autoAppliedCount} auto-applied, ${autoRes.summary.queuedCount} queued.`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Scan failed', 'error');
    } finally {
      setRunningScan(false);
    }
  };

  const handleSyncLiveOnly = async () => {
    setRunningScan(true);
    try {
      const res = await apiFetch<{ syncSummary: { newInserted: number } }>('/api/jobs/sync', {
        method: 'POST',
      });
      await loadWorkspace();
      showToast(`Synced ${res.syncSummary.newInserted} live verified jobs.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sync failed', 'error');
    } finally {
      setRunningScan(false);
    }
  };

  const handleToggleWatchlist = async (companyName: string) => {
    if (!profile) return;
    try {
      const res = await apiFetch<{ profile: UserProfile; watchlist_companies: string[] }>(
        '/api/profile/watchlist',
        {
          method: 'PUT',
          body: JSON.stringify({ toggleCompany: companyName }),
        }
      );
      setProfile(res.profile);
      const pinned = res.watchlist_companies.some(
        (c) => c.toLowerCase() === companyName.toLowerCase()
      );
      showToast(
        pinned
          ? `Pinned ${companyName} to Company Watchlist (+8 boost).`
          : `Removed ${companyName} from Company Watchlist.`,
        'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Watchlist update failed', 'error');
    }
  };

  const handleLaunchDemoFromLanding = async () => {
    setDemoBusy(true);
    try {
      const res = await apiFetch<{ token: string }>('/api/auth/demo', { method: 'POST' });
      setAuthToken(res.token);
      window.history.pushState({}, '', '/app/feed');
      await loadWorkspace();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to start demo workspace', 'error');
    } finally {
      setDemoBusy(false);
    }
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] dark:bg-[#09090B] flex items-center justify-center">
        <div className="surface-card rounded-xl px-5 py-3.5 flex items-center gap-2.5 text-xs font-medium text-zinc-600 dark:text-zinc-300">
          <BrandLogo className="w-4 h-4 animate-pulse" />
          Loading RoleSync...
        </div>
      </div>
    );
  }

  if (!user || !profile) {
    if (unauthView === 'landing') {
      return (
        <LandingPage
          demoBusy={demoBusy}
          onGetStarted={(mode) => {
            setAuthInitialMode(mode);
            setUnauthView('auth');
            window.history.pushState({}, '', '/auth');
          }}
          onLaunchDemo={handleLaunchDemoFromLanding}
        />
      );
    }
    return (
      <AuthScreen
        initialMode={authInitialMode}
        onBackToLanding={() => {
          setUnauthView('landing');
          window.history.pushState({}, '', '/');
        }}
        onAuthenticated={async () => {
          window.history.pushState({}, '', '/app/feed');
          await loadWorkspace();
        }}
      />
    );
  }

  if (!user.onboarding_completed) {
    return <OnboardingWizard user={user} profile={profile} onCompleted={loadWorkspace} />;
  }

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: typeof Briefcase;
    badge?: number;
  }> = [
    { id: 'feed', label: 'Live Opportunities', icon: Briefcase },
    { id: 'queue', label: 'Auto-Apply & Queue', icon: Zap, badge: kpis.queued },
    { id: 'tracker', label: 'Applications Tracker', icon: Kanban, badge: kpis.totalActive },
    { id: 'inbox', label: 'Career Gmail Inbox', icon: Mail },
    { id: 'analytics', label: 'Skill-Gap Analytics', icon: BarChart3 },
    { id: 'settings', label: 'Profile & Rules', icon: Settings },
  ];

  const initials = user.full_name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const renderSidebar = (isMobile = false) => {
    const collapsed = !isMobile && sidebarCollapsed;
    return (
      <div className="flex flex-col h-full justify-between p-3">
        <div className="space-y-4">
          {/* Brand + Collapse Toggle */}
          <div className="flex items-center justify-between px-1.5 pt-0.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <BrandLogo className="w-6 h-6 shrink-0" />
              {!collapsed && (
                <span className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 truncate">
                  RoleSync
                </span>
              )}
            </div>
            {!isMobile && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed((c) => !c)}
                title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
              >
                {collapsed ? (
                  <PanelLeftOpen className="w-4 h-4" />
                ) : (
                  <PanelLeftClose className="w-4 h-4" />
                )}
              </button>
            )}
          </div>

          {/* Navigation */}
          <nav className="space-y-0.5">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    navigateTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  title={collapsed ? item.label : undefined}
                  className={`relative w-full flex items-center ${
                    collapsed ? 'justify-center px-2' : 'justify-between px-2.5'
                  } py-2 rounded-lg text-xs font-medium transition-colors ${
                    active
                      ? 'text-zinc-900 dark:text-zinc-100'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 hover:bg-zinc-100/70 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={isMobile ? 'activeNavMobile' : 'activeNav'}
                      className="absolute inset-0 rounded-lg bg-zinc-100 dark:bg-white/[0.07] border border-zinc-200 dark:border-white/[0.1]"
                      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                    <item.icon className="w-4 h-4 shrink-0" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </span>
                  {!collapsed && item.badge !== undefined && item.badge > 0 && (
                    <span className="relative z-10 px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-white/[0.08] text-[10px] font-mono text-zinc-700 dark:text-zinc-300 tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Compact User Menu & Popover */}
        <div className="relative pt-3 border-t border-zinc-200 dark:border-white/[0.08]">
          <AnimatePresence>
            {userPopoverOpen && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.98 }}
                transition={{ duration: 0.14 }}
                className="absolute bottom-full left-0 right-0 mb-2 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/[0.12] shadow-xl p-1.5 space-y-1 z-30 min-w-[200px]"
              >
                <button
                  type="button"
                  onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                  className="w-full px-2.5 py-2 rounded-lg text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between transition-colors"
                >
                  <span className="flex items-center gap-2">
                    {theme === 'dark' ? (
                      <Sun className="w-3.5 h-3.5 text-amber-400" />
                    ) : (
                      <Moon className="w-3.5 h-3.5 text-zinc-500" />
                    )}
                    {theme === 'dark' ? 'Light Mode' : 'Obsidian Dark'}
                  </span>
                  <span className="text-[10px] font-mono text-zinc-400 uppercase">{theme}</span>
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full px-2.5 py-2 rounded-lg text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center gap-2 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          <button
            type="button"
            onClick={() => setUserPopoverOpen((o) => !o)}
            className={`w-full flex items-center ${
              collapsed ? 'justify-center px-1' : 'justify-between px-2'
            } py-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/[0.05] transition-colors`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-full bg-zinc-200 dark:bg-white/[0.08] border border-zinc-300 dark:border-white/[0.12] flex items-center justify-center text-[11px] font-mono font-semibold text-zinc-800 dark:text-zinc-200 shrink-0">
                {initials || 'RS'}
              </div>
              {!collapsed && (
                <div className="text-left min-w-0">
                  <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                    {user.full_name}
                  </div>
                  <div className="text-[10px] text-zinc-500 truncate">{user.email}</div>
                </div>
              )}
            </div>
            {!collapsed && <ChevronUp className="w-3.5 h-3.5 text-zinc-400 shrink-0" />}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] dark:bg-[#09090B] text-zinc-900 dark:text-zinc-100 flex">
      {/* Collapsible Left Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 border-r border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#0C0C0F] sticky top-0 h-screen z-20 transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[68px]' : 'w-[240px]'
        }`}
      >
        {renderSidebar(false)}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 32, stiffness: 320 }}
              className="relative z-10 w-[240px] bg-white dark:bg-[#0C0C0F] border-r border-zinc-200 dark:border-white/[0.08] h-full"
            >
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="absolute top-3 right-3 p-1 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
              >
                <X className="w-4 h-4" />
              </button>
              {renderSidebar(true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header with Engine Status Bar & Cmd+K */}
        <header className="sticky top-0 z-10 border-b border-zinc-200 dark:border-white/[0.08] bg-[#FAFAFA]/90 dark:bg-[#09090B]/90 backdrop-blur-md px-4 sm:px-6 lg:px-8 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-1.5 rounded-lg surface-card text-zinc-600 dark:text-zinc-300"
              >
                <Menu className="w-4 h-4" />
              </button>

              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 truncate">
                  {navItems.find((n) => n.id === activeTab)?.label}
                </h1>
                <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
                  {profile.degree} • {profile.branch} • {profile.graduation_year} • CGPA{' '}
                  {Number(profile.cgpa).toFixed(2)}
                </p>
              </div>
            </div>

            {/* Right: Cmd+K + Unified Engine Status Bar */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShortcutsOpen(true)}
                title="Keyboard Shortcuts (?)"
                className="hidden sm:inline-flex items-center justify-center p-1.5 rounded-lg surface-card hover:border-zinc-300 dark:hover:border-white/[0.16] text-zinc-500 dark:text-zinc-400 transition-colors"
              >
                <Keyboard className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="hidden sm:inline-flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg surface-card hover:border-zinc-300 dark:hover:border-white/[0.16] text-xs text-zinc-500 dark:text-zinc-400 transition-colors"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Search or jump...</span>
                <kbd className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200 dark:border-white/10 text-[10px] font-mono">
                  ⌘K
                </kbd>
              </button>

              {/* Engine Status Bar */}
              <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg surface-card">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-zinc-700 dark:text-zinc-300">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      profile.auto_apply_paused
                        ? 'bg-amber-400'
                        : 'bg-emerald-400 animate-pulse'
                    }`}
                  />
                  <span className="hidden md:inline">
                    {profile.auto_apply_paused
                      ? 'Engine Paused'
                      : `Engine Active • ≥${profile.auto_apply_threshold}%`}
                  </span>
                </span>

                <div className="h-3.5 w-px bg-zinc-200 dark:bg-white/[0.08]" />

                {/* Segmented Pill Switch: Auto | Queue | Off */}
                <div className="inline-flex p-0.5 rounded-md bg-zinc-100 dark:bg-white/[0.04]">
                  {(
                    [
                      { id: 'auto_apply', label: 'Auto' },
                      { id: 'queue_approval', label: 'Queue' },
                      { id: 'paused', label: 'Off' },
                    ] as const
                  ).map((opt) => {
                    const currentEngineState = profile.auto_apply_paused
                      ? 'paused'
                      : profile.automation_mode;
                    const active = currentEngineState === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => void handleEngineModeSwitch(opt.id)}
                        className={`relative px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                          active
                            ? 'text-zinc-900 dark:text-zinc-100'
                            : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="headerEngineMode"
                            className="absolute inset-0 rounded bg-white dark:bg-[#16161B] border border-zinc-200 dark:border-white/[0.08] shadow-sm"
                            transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                          />
                        )}
                        <span className="relative z-10">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => void handleQuickPauseToggle()}
                  title={profile.auto_apply_paused ? 'Resume Engine' : 'Pause Engine'}
                  className="p-1 rounded text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
                >
                  {profile.auto_apply_paused ? (
                    <Play className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Pause className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              <button
                type="button"
                disabled={runningScan}
                onClick={() => void handleRunScan()}
                className="px-3 py-1.5 rounded-lg btn-primary text-xs inline-flex items-center gap-1.5"
              >
                <Zap className={`w-3.5 h-3.5 ${runningScan ? 'animate-pulse' : ''}`} />
                {runningScan ? 'Scanning...' : 'Run Scan'}
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 space-y-5 max-w-[1440px] w-full mx-auto">
          {/* Dynamic Urgent OA & Interview Deadline Countdown Banner (<72h) */}
          <UrgentDeadlineBanner
            deadlines={urgentDeadlines}
            onOpenInbox={() => navigateTab('inbox')}
          />

          {/* Compact Single-Row KPI Ribbon */}
          <KpiSummaryBar
            kpis={kpis}
            onSelectTarget={(tab, statusFilter) => {
              navigateTab(tab);
              if (statusFilter) setTrackerStatusFilter(statusFilter);
            }}
          />

          {/* Active View */}
          {activeTab === 'feed' && (
            <LiveFeed
              externalSyncing={runningScan}
              watchlistCompanies={profile.watchlist_companies || []}
              onToggleWatchlist={handleToggleWatchlist}
              onApplied={loadWorkspace}
              onOpenApplication={(id) => setSelectedApplicationId(id)}
              onToast={showToast}
            />
          )}

          {activeTab === 'queue' && (
            <AutoApplyQueueView
              profile={profile}
              applications={applications}
              scanning={runningScan}
              onRefreshAll={loadWorkspace}
              onToast={showToast}
            />
          )}

          {activeTab === 'tracker' && (
            <ApplicationsTrackerView
              applications={applications}
              initialStatusFilter={trackerStatusFilter}
              onRefresh={loadWorkspace}
              onOpenApplication={(id) => setSelectedApplicationId(id)}
              onToast={showToast}
            />
          )}

          {activeTab === 'inbox' && (
            <CareerInboxView
              onSynced={loadWorkspace}
              onOpenApplication={(id) => setSelectedApplicationId(id)}
              onToast={showToast}
            />
          )}

          {activeTab === 'analytics' && (
            <AnalyticsView
              profile={profile}
              onProfileUpdated={loadWorkspace}
              onToast={showToast}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsProfileView
              user={user}
              profile={profile}
              onUpdated={loadWorkspace}
              onToast={showToast}
            />
          )}
        </main>
      </div>

      {/* Application Detail Drawer */}
      <ApplicationDetailDrawer
        applicationId={selectedApplicationId}
        onClose={() => setSelectedApplicationId(null)}
        onStatusUpdated={loadWorkspace}
      />

      {/* Command Palette (Cmd+K / Ctrl+K) */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        applications={applications}
        profile={profile}
        theme={theme}
        onNavigate={(tab) => navigateTab(tab)}
        onSyncLive={handleSyncLiveOnly}
        onRunScan={handleRunScan}
        onTogglePause={handleQuickPauseToggle}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onOpenApplication={(id) => setSelectedApplicationId(id)}
      />

      {/* Keyboard Shortcuts Cheat-Sheet Modal (?) */}
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      {/* Optimistic Toast Notification with Undo */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.16 }}
            className="fixed bottom-5 right-5 z-50 px-3.5 py-2.5 rounded-xl bg-zinc-900 dark:bg-[#16161B] border border-zinc-700 dark:border-white/[0.12] shadow-2xl text-xs text-zinc-100 flex items-center gap-3 max-w-md"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                toast.tone === 'success'
                  ? 'bg-emerald-400'
                  : toast.tone === 'error'
                    ? 'bg-rose-400'
                    : 'bg-zinc-400'
              }`}
            />
            <span className="leading-snug">{toast.message}</span>
            {toast.undo && (
              <button
                type="button"
                onClick={async () => {
                  const undoFn = toast.undo!.onClick;
                  setToast(null);
                  await undoFn();
                }}
                className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[11px] font-medium text-white shrink-0 transition-colors"
              >
                {toast.undo.label}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
