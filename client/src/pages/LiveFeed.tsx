import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Clock,
  ExternalLink,
  EyeOff,
  Filter,
  Flag,
  Flame,
  Layers,
  MapPin,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { PlatformBadge, StatusPill } from '../components/PlatformBadge';
import { JobDetailDrawer } from '../components/JobDetailDrawer';
import { MatchRing } from '../components/ui/MatchRing';
import { SpotlightCard } from '../components/ui/SpotlightCard';
import { apiFetch, formatFreshness } from '../lib/api';
import type { EnrichedJob, LiveFeedResponse, PlatformSlug } from '../types';

interface LiveFeedProps {
  externalSyncing?: boolean;
  watchlistCompanies?: string[];
  onToggleWatchlist?: (companyName: string) => Promise<void>;
  onApplied: () => Promise<void>;
  onOpenApplication: (appId: string) => void;
  onToast: (
    msg: string,
    tone?: 'success' | 'error' | 'info',
    undo?: { label: string; onClick: () => Promise<void> }
  ) => void;
}

const CORE_PLATFORM_TABS: Array<{
  slug: 'all' | PlatformSlug;
  label: string;
  alwaysShow?: boolean;
}> = [
  { slug: 'all', label: 'All Platforms', alwaysShow: true },
  { slug: 'linkedin', label: 'LinkedIn', alwaysShow: true },
  { slug: 'unstop', label: 'Unstop', alwaysShow: true },
  { slug: 'internshala', label: 'Internshala', alwaysShow: true },
  { slug: 'indeed', label: 'Indeed', alwaysShow: true },
  { slug: 'glassdoor', label: 'Glassdoor', alwaysShow: true },
  { slug: 'remotive', label: 'Remotive' },
  { slug: 'arbeitnow', label: 'Arbeitnow' },
  { slug: 'himalayas', label: 'Himalayas' },
];

const SCAN_STAGES = [
  'Checking LinkedIn & Global APIs...',
  'Scanning Unstop open opportunities...',
  'Parsing Internshala tech listings...',
  'Verifying HTTPS apply links & scoring eligibility...',
];

function formatDeadlineCountdown(expiresAtIso: string): {
  label: string;
  closingSoon: boolean;
} {
  const diffMs = new Date(expiresAtIso).getTime() - Date.now();
  const hours = Math.max(0, Math.floor(diffMs / 3_600_000));
  if (hours < 72) {
    if (hours < 24) {
      return { label: `Closes in ${Math.max(1, hours)}h`, closingSoon: true };
    }
    const days = Math.ceil(hours / 24);
    return { label: `Closes in ${days}d`, closingSoon: true };
  }
  return { label: 'Active', closingSoon: false };
}

function formatLastSynced(iso: string | null): string {
  if (!iso) return 'Just now';
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (mins === 0) return 'Synced just now';
  if (mins === 1) return 'Synced 1m ago';
  if (mins < 60) return `Synced ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `Synced ${hrs}h ago`;
}

function workModeLabel(mode: EnrichedJob['work_mode']): string {
  if (mode === 'remote') return 'Remote';
  if (mode === 'hybrid') return 'Hybrid';
  return 'On-Site';
}

export function LiveFeed({
  externalSyncing = false,
  watchlistCompanies = [],
  onToggleWatchlist,
  onApplied,
  onOpenApplication,
  onToast,
}: LiveFeedProps) {
  const [jobs, setJobs] = useState<EnrichedJob[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [platformCounts, setPlatformCounts] = useState<Record<PlatformSlug | 'all', number>>({
    all: 0,
    linkedin: 0,
    unstop: 0,
    internshala: 0,
    indeed: 0,
    glassdoor: 0,
    remotive: 0,
    arbeitnow: 0,
    himalayas: 0,
  });
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [scanStageIdx, setScanStageIdx] = useState(0);
  const [queueingId, setQueueingId] = useState<string | null>(null);
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [selectedJob, setSelectedJob] = useState<EnrichedJob | null>(null);
  const [focusedIdx, setFocusedIdx] = useState<number>(-1);
  const [failedLogos, setFailedLogos] = useState<Record<string, boolean>>({});

  const [platform, setPlatform] = useState<'all' | PlatformSlug>('all');
  const [oppType, setOppType] = useState<'all' | 'internship' | 'full_time'>('all');
  const [workMode, setWorkMode] = useState<'all' | 'remote' | 'hybrid' | 'onsite'>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sort, setSort] = useState<'newest' | 'expiring_soon' | 'priority'>('newest');
  const [hideIneligible, setHideIneligible] = useState(false);
  const [focusTop10, setFocusTop10] = useState(false);
  const [watchlistOnly, setWatchlistOnly] = useState(false);

  const isScanning = syncing || externalSyncing;

  useEffect(() => {
    if (!isScanning) {
      setScanStageIdx(0);
      return;
    }
    const timer = window.setInterval(() => {
      setScanStageIdx((prev) => (prev + 1) % SCAN_STAGES.length);
    }, 1100);
    return () => window.clearInterval(timer);
  }, [isScanning]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(t);
  }, [search]);

  const fetchLiveFeed = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        platform,
        type: oppType,
        workMode,
        search: debouncedSearch,
        sort: focusTop10 ? 'priority' : sort,
        hideIneligible: String(hideIneligible),
        focusTop10: String(focusTop10),
        watchlistOnly: String(watchlistOnly),
        limit: focusTop10 ? '10' : '60',
      });
      const res = await apiFetch<LiveFeedResponse>(`/api/jobs/live?${qs.toString()}`);
      setJobs(res.jobs);
      setTotalCount(res.totalCount);
      setPlatformCounts(res.platformCounts);
      setLastSyncedAt(res.lastSyncedAt);
      setFocusedIdx((prev) => (prev >= res.jobs.length ? res.jobs.length - 1 : prev));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load live feed', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchLiveFeed();
  }, [
    platform,
    oppType,
    workMode,
    debouncedSearch,
    sort,
    hideIneligible,
    focusTop10,
    watchlistOnly,
    watchlistCompanies.length,
  ]);

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const res = await apiFetch<{
        syncSummary: {
          newInserted: number;
          expiredDeactivated: number;
        };
      }>('/api/jobs/sync', { method: 'POST' });
      await fetchLiveFeed();
      await onApplied();
      onToast(
        `Synced ${res.syncSummary.newInserted} new verified listings (${res.syncSummary.expiredDeactivated} expired removed).`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Sync failed', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleQueueForAutoApply = async (job: EnrichedJob) => {
    setQueueingId(job.id);
    try {
      await apiFetch('/api/applications/apply', {
        method: 'POST',
        body: JSON.stringify({
          jobId: job.id,
          queueOnly: job.applicationStatus !== 'Discovered / Queued',
        }),
      });
      await fetchLiveFeed();
      await onApplied();
      onToast(
        job.applicationStatus === 'Discovered / Queued'
          ? `Submitted application for ${job.title} at ${job.company_name}.`
          : `Queued ${job.title} at ${job.company_name} for review.`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Action failed', 'error');
    } finally {
      setQueueingId(null);
    }
  };

  const handleReportDeadLink = async (job: EnrichedJob) => {
    setReportingId(job.id);
    const snapshot = jobs;
    setJobs((prev) => prev.filter((item) => item.id !== job.id));
    setTotalCount((prev) => Math.max(0, prev - 1));
    try {
      await apiFetch(`/api/jobs/${job.id}/mark-expired`, { method: 'POST' });
      onToast(`Marked ${job.company_name} (${job.title}) as closed.`, 'info');
    } catch (err) {
      setJobs(snapshot);
      setTotalCount(snapshot.length);
      onToast(err instanceof Error ? err.message : 'Failed to mark expired', 'error');
    } finally {
      setReportingId(null);
    }
  };

  const resetFilters = () => {
    setPlatform('all');
    setOppType('all');
    setWorkMode('all');
    setSearch('');
    setDebouncedSearch('');
    setSort('newest');
    setHideIneligible(false);
    setFocusTop10(false);
    setWatchlistOnly(false);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'Escape' && selectedJob) {
        setSelectedJob(null);
        return;
      }
      if (selectedJob) return;

      const lower = e.key.toLowerCase();
      if (lower === 'f') {
        e.preventDefault();
        setFocusTop10((v) => !v);
        return;
      }
      if (jobs.length === 0) return;

      if (lower === 'j') {
        e.preventDefault();
        setFocusedIdx((prev) => (prev < jobs.length - 1 ? prev + 1 : 0));
      } else if (lower === 'k') {
        e.preventDefault();
        setFocusedIdx((prev) => (prev > 0 ? prev - 1 : jobs.length - 1));
      } else if (e.key === 'Enter' && focusedIdx >= 0 && jobs[focusedIdx]) {
        e.preventDefault();
        setSelectedJob(jobs[focusedIdx]);
      } else if (lower === 'a' && focusedIdx >= 0 && jobs[focusedIdx]) {
        e.preventDefault();
        void handleQueueForAutoApply(jobs[focusedIdx]);
      } else if (lower === 'd' && focusedIdx >= 0 && jobs[focusedIdx]) {
        e.preventDefault();
        window.open(jobs[focusedIdx].verified_apply_url, '_blank', 'noopener,noreferrer');
      } else if (lower === 'x' && focusedIdx >= 0 && jobs[focusedIdx]) {
        e.preventDefault();
        void handleReportDeadLink(jobs[focusedIdx]);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusedIdx, jobs, selectedJob]);

  const visiblePlatformTabs = CORE_PLATFORM_TABS.filter(
    (tab) => tab.alwaysShow || (platformCounts[tab.slug] ?? 0) > 0 || platform === tab.slug
  );

  return (
    <div className="space-y-4">
      {/* Inline Shimmer Scan Progress Bar */}
      {isScanning && (
        <div className="surface-card rounded-xl overflow-hidden">
          <div className="h-0.5 w-full bg-zinc-200 dark:bg-white/[0.06] overflow-hidden relative">
            <div className="h-full w-2/5 bg-emerald-400 animate-scan-bar rounded-full" />
          </div>
          <div className="px-4 py-2 flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-300">
            <span className="flex items-center gap-2 font-mono text-[11px]">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {SCAN_STAGES[scanStageIdx]}
            </span>
            <span className="text-[11px] font-mono text-zinc-400">Live verification</span>
          </div>
        </div>
      )}

      {/* Live Status Header & Platform Tabs */}
      <div className="surface-card rounded-xl p-4 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Live Feed • Expired Auto-Removed
            </span>
            <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
              {totalCount} verified active
            </span>
            <span className="text-zinc-300 dark:text-zinc-700">•</span>
            <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
              {formatLastSynced(lastSyncedAt)}
            </span>
          </div>

          <button
            type="button"
            disabled={isScanning}
            onClick={handleSyncNow}
            className="px-3.5 py-1.5 rounded-lg btn-primary text-xs inline-flex items-center gap-1.5 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
            {isScanning ? 'Syncing...' : 'Sync Now'}
          </button>
        </div>

        {/* Platform Filter Pills with Sliding Indicator */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-zinc-100 dark:border-white/[0.06]">
          {visiblePlatformTabs.map((tab) => {
            const active = platform === tab.slug;
            const count = platformCounts[tab.slug] ?? 0;
            return (
              <button
                key={tab.slug}
                type="button"
                onClick={() => setPlatform(tab.slug)}
                className={`relative px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5 ${
                  active
                    ? 'text-zinc-900 dark:text-zinc-100'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="livePlatformTab"
                    className="absolute inset-0 rounded-lg bg-zinc-100 dark:bg-white/[0.08] border border-zinc-200 dark:border-white/[0.12]"
                    transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
                <span className="relative z-10 text-[10px] font-mono text-zinc-400 dark:text-zinc-500 tabular-nums">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Secondary Filter Strip */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex-1 min-w-[210px] relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by role, company, location, or skill..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg input-field text-xs"
            />
          </div>

          <select
            value={oppType}
            onChange={(e) => setOppType(e.target.value as typeof oppType)}
            className="px-2.5 py-1.5 rounded-lg input-field text-xs"
          >
            <option value="all">All Types</option>
            <option value="internship">Internships</option>
            <option value="full_time">Full-Time</option>
          </select>

          <select
            value={workMode}
            onChange={(e) => setWorkMode(e.target.value as typeof workMode)}
            className="px-2.5 py-1.5 rounded-lg input-field text-xs"
          >
            <option value="all">All Modes</option>
            <option value="remote">Remote</option>
            <option value="hybrid">Hybrid</option>
            <option value="onsite">On-Site</option>
          </select>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            className="px-2.5 py-1.5 rounded-lg input-field text-xs"
          >
            <option value="newest">Newest</option>
            <option value="priority">Priority Rank</option>
            <option value="expiring_soon">Closing Soon</option>
          </select>

          <button
            type="button"
            onClick={() => setFocusTop10(!focusTop10)}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              focusTop10
                ? 'bg-zinc-900 dark:bg-zinc-100 text-zinc-100 dark:text-zinc-950 border-transparent'
                : 'btn-secondary'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            Top 10 Focus
          </button>

          <button
            type="button"
            onClick={() => setWatchlistOnly(!watchlistOnly)}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              watchlistOnly
                ? 'bg-indigo-500/10 border-indigo-500/30 text-indigo-500 dark:text-indigo-400'
                : 'btn-secondary'
            }`}
          >
            <Star className="w-3.5 h-3.5" />
            Watchlist
          </button>

          <button
            type="button"
            onClick={() => setHideIneligible(!hideIneligible)}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              hideIneligible
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-600 dark:text-emerald-400'
                : 'btn-secondary'
            }`}
          >
            {hideIneligible ? <EyeOff className="w-3.5 h-3.5" /> : <Filter className="w-3.5 h-3.5" />}
            Eligible Only
          </button>
        </div>
      </div>

      {/* Loading Skeletons */}
      {loading ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="surface-card rounded-xl p-4 space-y-3 animate-pulse">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-zinc-200 dark:bg-white/[0.06]" />
                  <div className="space-y-1.5">
                    <div className="h-3 w-32 rounded bg-zinc-200 dark:bg-white/[0.06]" />
                    <div className="h-4 w-52 rounded bg-zinc-200 dark:bg-white/[0.06]" />
                  </div>
                </div>
                <div className="w-10 h-10 rounded-full bg-zinc-200 dark:bg-white/[0.06]" />
              </div>
              <div className="h-3 w-2/3 rounded bg-zinc-200 dark:bg-white/[0.05]" />
              <div className="h-8 w-full rounded-lg bg-zinc-100 dark:bg-white/[0.04]" />
            </div>
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <div className="surface-card rounded-xl p-12 text-center space-y-3">
          <Layers className="w-8 h-8 text-zinc-400 mx-auto" />
          <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            No active listings match your filters
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto">
            Reset filters or trigger a live sync to pull fresh opportunities across connected platforms.
          </p>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={resetFilters}
              className="px-3.5 py-1.5 rounded-lg btn-secondary text-xs inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Filters
            </button>
            <button
              type="button"
              disabled={isScanning}
              onClick={handleSyncNow}
              className="px-3.5 py-1.5 rounded-lg btn-primary text-xs inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
              Sync Now
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
          {jobs.map((job, idx) => {
            const fresh = formatFreshness(job.posted_at);
            const deadline = formatDeadlineCountdown(job.expires_at);
            const matchedSet = new Set(
              job.eligibility.matchedSkills.map((s) => s.toLowerCase())
            );
            const showImageLogo = Boolean(job.company_logo) && !failedLogos[job.id];
            const isPinnedWatchlist = watchlistCompanies.some(
              (c) => c.toLowerCase() === job.company_name.toLowerCase()
            );
            const isKeyboardFocused = focusedIdx === idx;

            return (
              <motion.div
                key={job.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, ease: 'easeOut', delay: Math.min(idx * 0.015, 0.16) }}
                onClick={() => setFocusedIdx(idx)}
              >
                <SpotlightCard
                  className={`p-4 h-full ${
                    isKeyboardFocused ? 'ring-1 ring-zinc-400 dark:ring-white/30' : ''
                  }`}
                >
                  <div className="space-y-3">
                    {/* Top Row */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        {showImageLogo ? (
                          <img
                            src={job.company_logo!}
                            alt={job.company_name}
                            onError={() =>
                              setFailedLogos((prev) => ({ ...prev, [job.id]: true }))
                            }
                            className="w-10 h-10 rounded-lg object-cover bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200 dark:border-white/[0.08] shrink-0"
                          />
                        ) : (
                          <div
                            className="w-10 h-10 rounded-lg flex items-center justify-center text-white font-semibold text-xs shrink-0 border border-white/10"
                            style={{ backgroundColor: job.company_logo_color || '#27272a' }}
                          >
                            {job.company_name.slice(0, 2).toUpperCase()}
                          </div>
                        )}

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                              {job.company_name}
                            </span>
                            {onToggleWatchlist && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void onToggleWatchlist(job.company_name);
                                }}
                                title={
                                  isPinnedWatchlist
                                    ? 'Remove from Company Watchlist'
                                    : 'Pin Company to Watchlist (+8 boost)'
                                }
                                className={`p-0.5 rounded transition-colors ${
                                  isPinnedWatchlist
                                    ? 'text-amber-400'
                                    : 'text-zinc-400 hover:text-amber-400'
                                }`}
                              >
                                <Star
                                  className="w-3 h-3"
                                  fill={isPinnedWatchlist ? 'currentColor' : 'none'}
                                />
                              </button>
                            )}
                            {job.eligibility.watchlistBoosted && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-500/10 border border-indigo-500/20 text-[10px] font-mono text-indigo-400">
                                +8 Boost
                              </span>
                            )}
                            {(job.sources && job.sources.length > 0
                              ? job.sources
                              : [
                                  {
                                    platform: job.primary_platform,
                                    external_id: job.id,
                                    apply_url: job.verified_apply_url,
                                    posted_at: job.posted_at,
                                  },
                                ]
                            ).map((src) => (
                              <PlatformBadge key={src.platform} platform={src.platform} />
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedJob(job)}
                            className="text-left group block w-full"
                          >
                            <h3 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 group-hover:underline mt-1 leading-snug">
                              {job.title}
                            </h3>
                          </button>
                        </div>
                      </div>

                      <MatchRing score={job.eligibility.matchScore} size={42} />
                    </div>

                    {/* Metadata Line */}
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                      <span className="font-mono inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {fresh.label}
                      </span>

                      <span
                        title={
                          job.link_verified_at
                            ? `Verified ${new Date(job.link_verified_at).toLocaleString()}`
                            : 'Verified HTTPS link'
                        }
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-medium"
                      >
                        <ShieldCheck className="w-3 h-3" />
                        Verified Link ✓
                      </span>

                      <span
                        className={`px-1.5 py-0.5 rounded font-mono font-medium ${
                          deadline.closingSoon
                            ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                            : 'bg-zinc-100 dark:bg-white/[0.04] text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        {deadline.label}
                      </span>

                      <span className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-white/[0.04] text-zinc-700 dark:text-zinc-300">
                        {workModeLabel(job.work_mode)}
                      </span>

                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3" />
                        {(job.locations || []).join(', ') || 'Remote'}
                      </span>

                      <span className="font-mono text-zinc-800 dark:text-zinc-200 font-medium">
                        {job.compensation}
                      </span>
                    </div>

                    {/* Skill Chips */}
                    {job.required_skills && job.required_skills.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {job.required_skills.slice(0, 6).map((skill) => {
                          const has = matchedSet.has(skill.toLowerCase());
                          return (
                            <span
                              key={skill}
                              className={`px-2 py-0.5 rounded text-[11px] border ${
                                has
                                  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                                  : 'bg-zinc-50 dark:bg-white/[0.02] border-zinc-200 dark:border-white/[0.08] text-zinc-500 dark:text-zinc-400'
                              }`}
                            >
                              {has ? '✓ ' : ''}
                              {skill}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Clean Action Footer */}
                  <div className="pt-3 mt-3 border-t border-zinc-100 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      {job.applicationStatus ? (
                        <button
                          type="button"
                          onClick={() => job.applicationId && onOpenApplication(job.applicationId)}
                          className="inline-flex items-center gap-1.5 hover:opacity-80 transition-opacity"
                        >
                          <StatusPill status={job.applicationStatus} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={reportingId === job.id}
                          onClick={() => handleReportDeadLink(job)}
                          className="text-[11px] text-zinc-400 hover:text-rose-500 dark:hover:text-rose-400 inline-flex items-center gap-1 transition-colors"
                        >
                          <Flag className="w-3 h-3" />
                          Report Dead Link
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedJob(job)}
                        className="px-2.5 py-1.5 rounded-lg btn-secondary text-xs inline-flex items-center gap-1"
                      >
                        ATS &amp; Details
                      </button>

                      {(!job.applicationStatus ||
                        job.applicationStatus === 'Discovered / Queued') && (
                        <button
                          type="button"
                          disabled={queueingId === job.id}
                          onClick={() => handleQueueForAutoApply(job)}
                          className="px-3 py-1.5 rounded-lg btn-secondary text-xs inline-flex items-center gap-1.5"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          {queueingId === job.id
                            ? 'Saving...'
                            : job.applicationStatus === 'Discovered / Queued'
                              ? 'Approve & Submit'
                              : 'Queue for Auto-Apply'}
                        </button>
                      )}

                      <a
                        href={job.verified_apply_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg btn-primary text-xs inline-flex items-center gap-1.5"
                      >
                        Direct Apply ↗
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </SpotlightCard>
              </motion.div>
            );
          })}
        </div>
      )}

      <JobDetailDrawer
        job={selectedJob}
        busy={selectedJob ? queueingId === selectedJob.id : false}
        onClose={() => setSelectedJob(null)}
        onQueueOrApply={handleQueueForAutoApply}
        onToast={onToast}
      />
    </div>
  );
}
