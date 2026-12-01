import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  EyeOff,
  Filter,
  Flag,
  Hourglass,
  Layers,
  MapPin,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { PlatformBadge, StatusPill } from '../components/PlatformBadge';
import { apiFetch, formatFreshness } from '../lib/api';
import type { EnrichedJob, LiveFeedResponse, PlatformSlug } from '../types';

interface LiveFeedProps {
  onApplied: () => Promise<void>;
  onOpenApplication: (appId: string) => void;
  onToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const CORE_PLATFORM_TABS: Array<{
  slug: 'all' | PlatformSlug;
  label: string;
  accent: string;
  alwaysShow?: boolean;
}> = [
  { slug: 'all', label: 'All Platforms', accent: 'bg-indigo-500 text-white border-indigo-400', alwaysShow: true },
  { slug: 'linkedin', label: 'LinkedIn', accent: 'bg-sky-500/20 text-sky-200 border-sky-400/50', alwaysShow: true },
  { slug: 'unstop', label: 'Unstop', accent: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/50', alwaysShow: true },
  { slug: 'internshala', label: 'Internshala', accent: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50', alwaysShow: true },
  { slug: 'indeed', label: 'Indeed', accent: 'bg-blue-500/20 text-blue-200 border-blue-400/50', alwaysShow: true },
  { slug: 'glassdoor', label: 'Glassdoor', accent: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50', alwaysShow: true },
  { slug: 'remotive', label: 'Remotive', accent: 'bg-teal-500/20 text-teal-200 border-teal-400/50' },
  { slug: 'arbeitnow', label: 'Arbeitnow', accent: 'bg-violet-500/20 text-violet-200 border-violet-400/50' },
  { slug: 'himalayas', label: 'Himalayas', accent: 'bg-amber-500/20 text-amber-200 border-amber-400/50' },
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
  if (mins === 0) return 'Last synced just now';
  if (mins === 1) return 'Last synced 1 min ago';
  if (mins < 60) return `Last synced ${mins} mins ago`;
  const hrs = Math.floor(mins / 60);
  return `Last synced ${hrs}h ago`;
}

function workModeLabel(mode: EnrichedJob['work_mode']): string {
  if (mode === 'remote') return 'Remote';
  if (mode === 'hybrid') return 'Hybrid';
  return 'On-Site';
}

export function LiveFeed({ onApplied, onOpenApplication, onToast }: LiveFeedProps) {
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
  const [queueingId, setQueueingId] = useState<string | null>(null);
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [failedLogos, setFailedLogos] = useState<Record<string, boolean>>({});

  const [platform, setPlatform] = useState<'all' | PlatformSlug>('all');
  const [oppType, setOppType] = useState<'all' | 'internship' | 'full_time'>('all');
  const [workMode, setWorkMode] = useState<'all' | 'remote' | 'hybrid' | 'onsite'>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sort, setSort] = useState<'newest' | 'expiring_soon'>('newest');
  const [hideIneligible, setHideIneligible] = useState(false);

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
        sort,
        hideIneligible: String(hideIneligible),
        limit: '60',
      });
      const res = await apiFetch<LiveFeedResponse>(`/api/jobs/live?${qs.toString()}`);
      setJobs(res.jobs);
      setTotalCount(res.totalCount);
      setPlatformCounts(res.platformCounts);
      setLastSyncedAt(res.lastSyncedAt);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load RoleSync Live Feed', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchLiveFeed();
  }, [platform, oppType, workMode, debouncedSearch, sort, hideIneligible]);

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const res = await apiFetch<{
        syncSummary: {
          totalFetched: number;
          newInserted: number;
          mergedSources: number;
          skippedUnverified?: number;
          expiredDeactivated: number;
        };
      }>('/api/jobs/sync', { method: 'POST' });
      await fetchLiveFeed();
      await onApplied();
      onToast(
        `Live sync complete: ${res.syncSummary.newInserted} verified new jobs, ${res.syncSummary.expiredDeactivated} expired removed.`,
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
          ? `Submitted application for ${job.title} at ${job.company_name}!`
          : `Queued ${job.title} at ${job.company_name} for Auto-Apply!`,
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
    try {
      await apiFetch(`/api/jobs/${job.id}/mark-expired`, { method: 'POST' });
      setJobs((prev) => prev.filter((item) => item.id !== job.id));
      setTotalCount((prev) => Math.max(0, prev - 1));
      onToast(`Removed dead/expired link for ${job.company_name} (${job.title}).`, 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to report dead link', 'error');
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
  };

  const badgeToneClass = (tone: string) => {
    switch (tone) {
      case 'emerald':
        return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
      case 'indigo':
        return 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30';
      case 'amber':
        return 'bg-amber-500/15 text-amber-300 border-amber-500/35';
      case 'rose':
        return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
      default:
        return 'bg-slate-800/70 text-slate-300 border-white/10';
    }
  };

  const visiblePlatformTabs = CORE_PLATFORM_TABS.filter(
    (tab) => tab.alwaysShow || (platformCounts[tab.slug] ?? 0) > 0 || platform === tab.slug
  );

  return (
    <div className="space-y-4">
      {/* Live Status Header */}
      <div className="glass-card rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-semibold">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
              Live Feed • Expired Auto-Removed
            </span>
            <span className="text-xs font-mono text-slate-300 bg-white/5 border border-white/10 px-2.5 py-1 rounded-full tabular-nums">
              {totalCount} Verified Live Opportunities
            </span>
          </div>
          <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-slate-500" />
            <span>{formatLastSynced(lastSyncedAt)}</span>
            <span>•</span>
            <span>Every Apply URL is live HTTP-verified &amp; checked for active tech openings</span>
          </div>
        </div>

        <button
          type="button"
          disabled={syncing}
          onClick={handleSyncNow}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-emerald-500 hover:from-indigo-400 hover:to-emerald-400 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/20 transition disabled:opacity-60 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Verifying & Syncing Live Jobs...' : 'Sync Now'}
        </button>
      </div>

      {/* Platform Filter Bar with Live Counts */}
      <div className="glass-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {visiblePlatformTabs.map((tab) => {
            const active = platform === tab.slug;
            const count = platformCounts[tab.slug] ?? 0;
            return (
              <button
                key={tab.slug}
                type="button"
                onClick={() => setPlatform(tab.slug)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition inline-flex items-center gap-2 ${
                  active
                    ? tab.accent
                    : 'bg-slate-950/60 text-slate-400 border-white/10 hover:text-white hover:border-white/20'
                }`}
              >
                <span>{tab.label}</span>
                <span className="px-1.5 py-0.5 rounded-md bg-black/30 font-mono text-[10px] tabular-nums">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Secondary Filter & Sort Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
          <div className="lg:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, company, location, or skill (e.g. React, Python)..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-400"
            />
          </div>

          <select
            value={oppType}
            onChange={(e) => setOppType(e.target.value as typeof oppType)}
            className="lg:col-span-2 px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-slate-200"
          >
            <option value="all">All Types</option>
            <option value="internship">Internships</option>
            <option value="full_time">Full-Time</option>
          </select>

          <select
            value={workMode}
            onChange={(e) => setWorkMode(e.target.value as typeof workMode)}
            className="lg:col-span-2 px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-slate-200"
          >
            <option value="all">All Work Modes</option>
            <option value="remote">Remote</option>
            <option value="hybrid">Hybrid</option>
            <option value="onsite">On-Site</option>
          </select>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as 'newest' | 'expiring_soon')}
            className="lg:col-span-1.5 px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-slate-200"
          >
            <option value="newest">Newest First</option>
            <option value="expiring_soon">Closing Soon</option>
          </select>

          <button
            type="button"
            onClick={() => setHideIneligible(!hideIneligible)}
            className={`lg:col-span-1.5 px-3 py-2 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition ${
              hideIneligible
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : 'bg-slate-950/70 border-white/10 text-slate-400 hover:text-white'
            }`}
          >
            {hideIneligible ? <EyeOff className="w-3.5 h-3.5" /> : <Filter className="w-3.5 h-3.5" />}
            Eligible Only
          </button>
        </div>
      </div>

      {/* Loading Skeleton Shimmer */}
      {loading ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="glass-card rounded-2xl p-5 space-y-4 animate-pulse">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-slate-800/90" />
                  <div className="space-y-2">
                    <div className="h-3 w-36 rounded bg-slate-800" />
                    <div className="h-4 w-56 rounded bg-slate-800" />
                  </div>
                </div>
                <div className="h-10 w-14 rounded-2xl bg-slate-800" />
              </div>
              <div className="h-3 w-3/4 rounded bg-slate-800/80" />
              <div className="flex gap-2">
                <div className="h-5 w-16 rounded-full bg-slate-800" />
                <div className="h-5 w-20 rounded-full bg-slate-800" />
              </div>
              <div className="h-8 w-full rounded-xl bg-slate-800/60" />
            </div>
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <div className="glass-card rounded-2xl p-12 text-center space-y-3">
          <Layers className="w-9 h-9 text-slate-500 mx-auto" />
          <div className="text-sm font-semibold text-white">
            No live verified tech jobs match your current filters
          </div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Click &ldquo;Sync Now&rdquo; to fetch fresh verified listings from Unstop, Internshala, and public tech feeds, or reset filters.
          </p>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={resetFilters}
              className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Filters
            </button>
            <button
              type="button"
              disabled={syncing}
              onClick={handleSyncNow}
              className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              Sync Live Jobs
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {jobs.map((job, idx) => {
            const fresh = formatFreshness(job.posted_at);
            const deadline = formatDeadlineCountdown(job.expires_at);
            const matchedSet = new Set(
              job.eligibility.matchedSkills.map((s) => s.toLowerCase())
            );
            const showImageLogo = Boolean(job.company_logo) && !failedLogos[job.id];

            return (
              <motion.div
                key={job.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(idx * 0.02, 0.2) }}
                className="glass-card rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-white/20 transition"
              >
                <div className="space-y-3">
                  {/* Top Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      {showImageLogo ? (
                        <img
                          src={job.company_logo!}
                          alt={job.company_name}
                          onError={() =>
                            setFailedLogos((prev) => ({ ...prev, [job.id]: true }))
                          }
                          className="w-11 h-11 rounded-2xl object-cover bg-white/10 border border-white/15 shrink-0"
                        />
                      ) : (
                        <div
                          className="w-11 h-11 rounded-2xl flex items-center justify-center text-white font-bold text-base shrink-0 border border-white/15 shadow-inner"
                          style={{ backgroundColor: job.company_logo_color || '#4f46e5' }}
                        >
                          {job.company_name.slice(0, 2).toUpperCase()}
                        </div>
                      )}

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-slate-300">
                            {job.company_name}
                          </span>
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
                        <h3 className="text-base font-bold text-white mt-1 leading-snug">
                          {job.title}
                        </h3>
                      </div>
                    </div>

                    <div
                      className={`shrink-0 px-3 py-1.5 rounded-2xl border text-center ${
                        job.eligibility.matchScore >= 85
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                          : job.eligibility.matchScore >= 65
                            ? 'bg-indigo-500/15 border-indigo-500/35 text-indigo-300'
                            : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                      }`}
                    >
                      <div className="text-base font-extrabold font-mono leading-none tabular-nums">
                        {job.eligibility.matchScore}%
                      </div>
                      <div className="text-[9px] uppercase tracking-wider opacity-80 mt-0.5">
                        Match
                      </div>
                    </div>
                  </div>

                  {/* Freshness + Verified Link + Deadline + Metadata Strip */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                        fresh.isJustPosted
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-white/5 text-slate-300 border-white/10'
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      {fresh.label}
                    </span>

                    <span
                      title={
                        job.link_verified_at
                          ? `HTTP verified at ${new Date(job.link_verified_at).toLocaleString()}`
                          : 'Verified HTTPS apply link'
                      }
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                    >
                      <ShieldCheck className="w-3 h-3" />
                      Verified Link ✓
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                        deadline.closingSoon
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                          : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                      }`}
                    >
                      <Hourglass className="w-3 h-3" />
                      {deadline.label}
                    </span>

                    <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[11px] text-slate-200">
                      {workModeLabel(job.work_mode)}
                    </span>

                    <span className="inline-flex items-center gap-1 text-slate-400">
                      <MapPin className="w-3.5 h-3.5 text-slate-500" />
                      {(job.locations || []).join(', ') || 'Remote'}
                    </span>

                    <span className="text-indigo-200 font-semibold">{job.compensation}</span>
                  </div>

                  {/* Visual Eligibility Pills */}
                  <div className="flex flex-wrap gap-1.5">
                    {job.eligibility.badges.map((b, i) => (
                      <span
                        key={i}
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${badgeToneClass(
                          b.tone
                        )}`}
                      >
                        {b.label}
                      </span>
                    ))}
                  </div>

                  <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                    {job.description_snippet}
                  </p>

                  {/* Skill Tags */}
                  <div className="flex flex-wrap gap-1.5">
                    {(job.required_skills || []).slice(0, 7).map((skill) => {
                      const has = matchedSet.has(skill.toLowerCase());
                      return (
                        <span
                          key={skill}
                          className={`px-2 py-0.5 rounded-lg text-[11px] border ${
                            has
                              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                              : 'bg-slate-950/60 border-white/10 text-slate-400'
                          }`}
                        >
                          {has ? '✓ ' : ''}
                          {skill}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* Primary CTAs */}
                <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    {job.applicationStatus ? (
                      <button
                        type="button"
                        onClick={() => job.applicationId && onOpenApplication(job.applicationId)}
                        className="inline-flex items-center gap-2 hover:opacity-85 transition"
                      >
                        <StatusPill status={job.applicationStatus} />
                        <span className="text-[11px] text-slate-400 underline">Drawer</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        {job.opportunity_type === 'internship' ? 'Internship' : 'Full-Time'}
                      </span>
                    )}

                    <button
                      type="button"
                      disabled={reportingId === job.id}
                      onClick={() => handleReportDeadLink(job)}
                      title="Mark this listing as expired / closed and remove from feed"
                      className="text-[11px] text-slate-500 hover:text-rose-300 inline-flex items-center gap-1 transition disabled:opacity-50"
                    >
                      <Flag className="w-3 h-3" />
                      {reportingId === job.id ? 'Reporting...' : 'Report Dead Link'}
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <a
                      href={job.verified_apply_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-slate-100 inline-flex items-center gap-1.5 transition"
                    >
                      Direct Apply ↗
                      <ExternalLink className="w-3 h-3" />
                    </a>

                    {!job.applicationStatus || job.applicationStatus === 'Discovered / Queued' ? (
                      <button
                        type="button"
                        disabled={queueingId === job.id}
                        onClick={() => handleQueueForAutoApply(job)}
                        className="px-3.5 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow shadow-indigo-500/25 transition disabled:opacity-60"
                      >
                        {job.applicationStatus === 'Discovered / Queued' ? (
                          <Zap className="w-3.5 h-3.5" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        {queueingId === job.id
                          ? 'Saving...'
                          : job.applicationStatus === 'Discovered / Queued'
                            ? 'Approve & Submit'
                            : 'Queue for Auto-Apply'}
                      </button>
                    ) : null}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
