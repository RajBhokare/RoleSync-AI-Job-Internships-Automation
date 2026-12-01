import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Briefcase,
  CheckCircle2,
  Kanban,
  LogOut,
  Mail,
  Menu,
  Pause,
  Play,
  Settings,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { ApplicationDetailDrawer } from './components/ApplicationDetailDrawer';
import { ApplicationsTrackerView } from './components/ApplicationsTrackerView';
import { AuthScreen } from './components/AuthScreen';
import { AutoApplyQueueView } from './components/AutoApplyQueueView';
import { CareerInboxView } from './components/CareerInboxView';
import { KpiSummaryBar } from './components/KpiSummaryBar';
import { LiveFeedView } from './components/LiveFeedView';
import { OnboardingWizard } from './components/OnboardingWizard';
import { SettingsProfileView } from './components/SettingsProfileView';
import { apiFetch, clearAuthToken, getAuthToken, setAuthToken } from './lib/api';
import type {
  ApplicationKpis,
  ApplicationRecord,
  GmailConnection,
  User,
  UserProfile,
} from './types';

type NavTab = 'feed' | 'queue' | 'tracker' | 'inbox' | 'settings';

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

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [gmail, setGmail] = useState<GmailConnection | null>(null);
  const [applications, setApplications] = useState<ApplicationRecord[]>([]);
  const [kpis, setKpis] = useState<ApplicationKpis>(EMPTY_KPIS);
  const [booting, setBooting] = useState(true);

  const [activeTab, setActiveTab] = useState<NavTab>('feed');
  const [trackerStatusFilter, setTrackerStatusFilter] = useState('All');
  const [selectedApplicationId, setSelectedApplicationId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    tone: 'success' | 'error' | 'info';
  } | null>(null);

  const showToast = useCallback(
    (message: string, tone: 'success' | 'error' | 'info' = 'info') => {
      setToast({ message, tone });
      window.setTimeout(() => {
        setToast((curr) => (curr?.message === message ? null : curr));
      }, 4500);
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
        gmail: GmailConnection | null;
      }>('/api/auth/me');
      setUser(me.user);
      setProfile(me.profile);
      setGmail(me.gmail);

      if (me.user.onboarding_completed) {
        const appsRes = await apiFetch<{
          applications: ApplicationRecord[];
          kpis: ApplicationKpis;
        }>('/api/applications');
        setApplications(appsRes.applications);
        setKpis(appsRes.kpis);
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
      window.history.replaceState({}, '', '/');
    }
    if (urlTab && ['feed', 'queue', 'tracker', 'inbox', 'settings'].includes(urlTab)) {
      setActiveTab(urlTab);
    }
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleLogout = () => {
    clearAuthToken();
    setUser(null);
    setProfile(null);
    setApplications([]);
    setKpis(EMPTY_KPIS);
  };

  const handleQuickPauseToggle = async () => {
    if (!profile) return;
    const res = await apiFetch<{ profile: UserProfile }>('/api/profile/automation', {
      method: 'PATCH',
      body: JSON.stringify({ auto_apply_paused: !profile.auto_apply_paused }),
    });
    setProfile(res.profile);
    showToast(
      res.profile.auto_apply_paused ? 'Auto-Apply paused.' : 'Auto-Apply active!',
      'info'
    );
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-[#080C14] flex items-center justify-center">
        <div className="glass-card rounded-2xl px-6 py-4 flex items-center gap-3 text-sm text-slate-300">
          <Zap className="w-5 h-5 text-indigo-400 animate-pulse" />
          Initializing ApplyPulse workspace...
        </div>
      </div>
    );
  }

  if (!user || !profile) {
    return <AuthScreen onAuthenticated={loadWorkspace} />;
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
    { id: 'settings', label: 'Profile & Rules', icon: Settings },
  ];

  const SidebarContent = () => (
    <div className="flex flex-col h-full justify-between p-4">
      <div className="space-y-6">
        <div className="flex items-center gap-2.5 px-2 pt-1">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-emerald-500 flex items-center justify-center shadow-lg shadow-indigo-500/25">
            <Zap className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="text-sm font-extrabold text-white tracking-tight">ApplyPulse</div>
            <div className="text-[10px] text-slate-400">Multi-Platform Career AI</div>
          </div>
        </div>

        <nav className="space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition border ${
                  active
                    ? 'bg-indigo-500/15 border-indigo-400/40 text-white'
                    : 'bg-transparent border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <item.icon
                    className={`w-4 h-4 ${active ? 'text-indigo-300' : 'text-slate-400'}`}
                  />
                  {item.label}
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-white/10 text-slate-200">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Automation Quick Control Card */}
        <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-white">Auto-Apply</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                profile.auto_apply_paused
                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
              }`}
            >
              {profile.auto_apply_paused ? 'Paused' : 'Running'}
            </span>
          </div>
          <div className="text-[11px] text-slate-400">
            Threshold: ≥{profile.auto_apply_threshold}% • CGPA {Number(profile.cgpa).toFixed(2)}
          </div>
          <button
            type="button"
            onClick={handleQuickPauseToggle}
            className="w-full py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-slate-200 inline-flex items-center justify-center gap-1.5"
          >
            {profile.auto_apply_paused ? (
              <>
                <Play className="w-3 h-3 text-emerald-400" /> Resume Engine
              </>
            ) : (
              <>
                <Pause className="w-3 h-3 text-amber-400" /> Pause Engine
              </>
            )}
          </button>
        </div>
      </div>

      {/* User Account Card */}
      <div className="space-y-2 pt-4 border-t border-white/10">
        <div className="px-2">
          <div className="text-xs font-semibold text-white truncate">{user.full_name}</div>
          <div className="text-[11px] text-slate-400 truncate">{user.email}</div>
          <div className="text-[10px] text-emerald-400 mt-0.5 flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" />
            {gmail?.is_connected ? 'Career Gmail Synced' : 'Account Isolated (RLS)'}
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full px-3 py-2 rounded-xl bg-white/5 hover:bg-rose-500/15 border border-white/10 hover:border-rose-500/30 text-xs font-medium text-slate-300 hover:text-rose-200 flex items-center gap-2 transition"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#080C14] text-slate-100 flex relative">
      {/* Ambient Radial Lighting */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-48 left-1/4 w-[38rem] h-[38rem] rounded-full bg-indigo-600/10 blur-[140px]" />
        <div className="absolute bottom-0 right-1/5 w-[32rem] h-[32rem] rounded-full bg-emerald-500/8 blur-[140px]" />
      </div>

      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-white/10 bg-[#090E18]/90 backdrop-blur-2xl sticky top-0 h-screen z-20">
        <SidebarContent />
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
              className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              className="relative z-10 w-64 bg-[#090E18] border-r border-white/10 h-full"
            >
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="absolute top-3 right-3 p-1.5 rounded-lg bg-white/5 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
              <SidebarContent />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <main className="relative z-10 flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Top Mobile Header + Page Title */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl glass-card text-slate-300"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
                {navItems.find((n) => n.id === activeTab)?.label}
              </h1>
              <p className="text-xs text-slate-400">
                {profile.degree} • {profile.branch} • Batch {profile.graduation_year} •{' '}
                {profile.skills.length} verified skills
              </p>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-2">
            <span className="px-3 py-1.5 rounded-xl glass-card text-xs text-slate-300 inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
              5 Platforms Synced
            </span>
          </div>
        </div>

        {/* Top KPI Summary Bar */}
        <KpiSummaryBar
          kpis={kpis}
          onSelectTarget={(tab, statusFilter) => {
            setActiveTab(tab);
            if (statusFilter) setTrackerStatusFilter(statusFilter);
          }}
        />

        {/* Active View */}
        {activeTab === 'feed' && (
          <LiveFeedView
            onApplied={loadWorkspace}
            onOpenApplication={(id) => setSelectedApplicationId(id)}
            onToast={showToast}
          />
        )}

        {activeTab === 'queue' && (
          <AutoApplyQueueView
            profile={profile}
            applications={applications}
            onRefreshAll={loadWorkspace}
            onOpenApplication={(id) => setSelectedApplicationId(id)}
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

        {activeTab === 'settings' && (
          <SettingsProfileView
            user={user}
            profile={profile}
            onUpdated={loadWorkspace}
            onToast={showToast}
          />
        )}
      </main>

      {/* Slide-Over Application Detail Drawer */}
      <ApplicationDetailDrawer
        applicationId={selectedApplicationId}
        onClose={() => setSelectedApplicationId(null)}
        onStatusUpdated={loadWorkspace}
      />

      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-2xl border shadow-2xl backdrop-blur-xl text-xs font-semibold max-w-sm ${
              toast.tone === 'success'
                ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-200'
                : toast.tone === 'error'
                  ? 'bg-rose-950/90 border-rose-500/40 text-rose-200'
                  : 'bg-slate-900/95 border-indigo-500/40 text-indigo-200'
            }`}
          >
            {toast.message}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
