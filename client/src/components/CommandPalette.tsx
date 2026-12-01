import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  Kanban,
  Mail,
  Moon,
  Pause,
  Play,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Zap,
} from 'lucide-react';
import type { ApplicationRecord, UserProfile } from '../types';

export type NavTab = 'feed' | 'queue' | 'tracker' | 'inbox' | 'analytics' | 'settings';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  applications: ApplicationRecord[];
  profile: UserProfile;
  theme: 'dark' | 'light';
  onNavigate: (tab: NavTab) => void;
  onSyncLive: () => Promise<void>;
  onRunScan: () => Promise<void>;
  onTogglePause: () => Promise<void>;
  onToggleTheme: () => void;
  onOpenApplication: (appId: string) => void;
}

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: typeof Briefcase;
  action: () => void;
}

export function CommandPalette({
  open,
  onClose,
  applications,
  profile,
  theme,
  onNavigate,
  onSyncLive,
  onRunScan,
  onTogglePause,
  onToggleTheme,
  onOpenApplication,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setSelectedIndex(0);
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const base: PaletteItem[] = [
      {
        id: 'nav-feed',
        group: 'Navigation',
        label: 'Go to Live Opportunities',
        hint: 'Feed',
        icon: Briefcase,
        action: () => {
          onNavigate('feed');
          onClose();
        },
      },
      {
        id: 'nav-queue',
        group: 'Navigation',
        label: 'Go to Auto-Apply & Queue',
        hint: 'Queue',
        icon: Zap,
        action: () => {
          onNavigate('queue');
          onClose();
        },
      },
      {
        id: 'nav-tracker',
        group: 'Navigation',
        label: 'Go to Applications Tracker',
        hint: 'Kanban',
        icon: Kanban,
        action: () => {
          onNavigate('tracker');
          onClose();
        },
      },
      {
        id: 'nav-inbox',
        group: 'Navigation',
        label: 'Go to Career Gmail Inbox',
        hint: 'Inbox',
        icon: Mail,
        action: () => {
          onNavigate('inbox');
          onClose();
        },
      },
      {
        id: 'nav-analytics',
        group: 'Navigation',
        label: 'Go to Skill-Gap Analytics',
        hint: 'Analytics',
        icon: BarChart3,
        action: () => {
          onNavigate('analytics');
          onClose();
        },
      },
      {
        id: 'nav-settings',
        group: 'Navigation',
        label: 'Go to Profile, Rules & Q&A Vault',
        hint: 'Settings',
        icon: Settings,
        action: () => {
          onNavigate('settings');
          onClose();
        },
      },
      {
        id: 'act-sync',
        group: 'Actions',
        label: 'Sync Live Platform Opportunities',
        hint: 'Unstop • Internshala • Remotive • Arbeitnow',
        icon: RefreshCw,
        action: () => {
          void onSyncLive();
          onClose();
        },
      },
      {
        id: 'act-scan',
        group: 'Actions',
        label: 'Run Auto-Apply Eligibility Scan',
        hint: `≥${profile.auto_apply_threshold}% match`,
        icon: Zap,
        action: () => {
          void onRunScan();
          onClose();
        },
      },
      {
        id: 'act-pause',
        group: 'Actions',
        label: profile.auto_apply_paused
          ? 'Resume Automation Engine'
          : 'Pause Automation Engine',
        hint: profile.auto_apply_paused ? 'Paused' : 'Active',
        icon: profile.auto_apply_paused ? Play : Pause,
        action: () => {
          void onTogglePause();
          onClose();
        },
      },
      {
        id: 'act-theme',
        group: 'Actions',
        label: theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        hint: 'Theme',
        icon: theme === 'dark' ? Sun : Moon,
        action: () => {
          onToggleTheme();
          onClose();
        },
      },
    ];

    const appItems: PaletteItem[] = applications.slice(0, 12).map((app) => ({
      id: `app-${app.id}`,
      group: 'Applications',
      label: `${app.company} — ${app.role_title}`,
      hint: app.status,
      icon: ArrowRight,
      action: () => {
        onOpenApplication(app.id);
        onClose();
      },
    }));

    const all = [...base, ...appItems];
    if (!query.trim()) return all.slice(0, 11);
    const q = query.toLowerCase();
    return all
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          (item.hint || '').toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [
    applications,
    onClose,
    onNavigate,
    onOpenApplication,
    onRunScan,
    onSyncLive,
    onTogglePause,
    onToggleTheme,
    profile.auto_apply_paused,
    profile.auto_apply_threshold,
    query,
    theme,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          items.length ? (prev - 1 + items.length) % items.length : 0
        );
      } else if (e.key === 'Enter' && items[selectedIndex]) {
        e.preventDefault();
        items[selectedIndex].action();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [items, onClose, open, selectedIndex]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] px-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -8 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            className="relative z-10 w-full max-w-lg rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/[0.12] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center gap-2.5 px-4 py-3 border-b border-zinc-200 dark:border-white/[0.08]">
              <Search className="w-4 h-4 text-zinc-400 shrink-0" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search commands, views, or applications..."
                className="w-full bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
              />
              <kbd className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200 dark:border-white/10 text-[10px] font-mono text-zinc-500">
                ESC
              </kbd>
            </div>

            <div className="max-h-80 overflow-y-auto p-1.5 space-y-0.5">
              {items.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-500">
                  No matching commands or applications.
                </div>
              ) : (
                items.map((item, idx) => {
                  const active = idx === selectedIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={item.action}
                      className={`w-full px-3 py-2 rounded-lg flex items-center justify-between gap-3 text-left text-xs transition-colors ${
                        active
                          ? 'bg-zinc-100 dark:bg-white/[0.08] text-zinc-900 dark:text-zinc-100'
                          : 'text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <item.icon className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                        <span className="font-medium truncate">{item.label}</span>
                      </span>
                      {item.hint && (
                        <span className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 shrink-0">
                          {item.hint}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
