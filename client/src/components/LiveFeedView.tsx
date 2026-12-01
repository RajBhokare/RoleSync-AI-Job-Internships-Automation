import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  EyeOff,
  Filter,
  MapPin,
  RefreshCw,
  Search,
  Sparkles,
  Zap,
} from 'lucide-react';
import { apiFetch, formatFreshness } from '../lib/api';
import type { EnrichedJob, PlatformName } from '../types';
import { PlatformBadge, StatusPill } from './PlatformBadge';

interface LiveFeedViewProps {
  onApplied: () => Promise<void>;
  onOpenApplication: (appId: string) => void;
  onToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const PLATFORMS: Array<'All' | PlatformName> = [
  'All',
  'LinkedIn',
  'Internshala',
  'Unstop',
  'Indeed',
  'Glassdoor',
];

export function LiveFeedView({ onApplied, onOpenApplication, onToast }: LiveFeedViewProps) {
  const [jobs, setJobs] = useState<EnrichedJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [polling, setPolling] = useState(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);

  const [platform, setPlatform] = useState<'All' | PlatformName>('All');
  const [opportunityType, setOpportunityType] = useState<'All' | 'Internship' | 'Full-Time'>('All');
  const [workMode, setWorkMode] = useState<'All' | 'Remote' | 'Hybrid' | 'On-Site'>('All');
  const [search, setSearch] = useState('');
  const [hideIneligible, setHideIneligible] = useState(false);
  const [sort, setSort] = useState<'newest' | 'match'>('newest');

  const fetchJobs = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        platform,
        opportunityType,
        workMode,
        search,
        hideIneligible: String(hideIneligible),
        sort,
      });
      const res = await apiFetch<{ jobs: EnrichedJob[] }>(`/api/jobs?${qs.toString()}`);
      setJobs(res.jobs);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load job feed', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchJobs();
  }, [platform, opportunityType, workMode, hideIneligible, sort]);

  const handlePollNow = async () => {
    setPolling(true);
    try {
      const res = await apiFetch<{
        ingestedCount: number;
        automation: { autoAppliedCount: number; queuedCount: number };
      }>('/api/jobs/poll', { method: 'POST' });
      await fetchJobs();
      await onApplied();
      onToast(
        `Ingested ${res.ingestedCount} newest jobs • ${res.automation.autoAppliedCount} auto-applied, ${res.automation.queuedCount} queued.`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Polling failed', 'error');
    } finally {
      setPolling(false);
    }
  };

  const handleOneClickApply = async (job: EnrichedJob) => {
    setApplyingId(job.id);
    try {
      await apiFetch('/api/applications/apply', {
        method: 'POST',
        body: JSON.stringify({ jobId: job.id }),
      });
      await fetchJobs();
      await onApplied();
      onToast(`Applied to ${job.role_title} at ${job.company}!`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to apply', 'error');
    } finally {
      setApplyingId(null);
    }
  };

  const badgeToneClass = (tone: string) => {
    switch (tone) {
      case 'emerald':
        return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
      case 'indigo':
        return 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30';
      case 'amber':
        return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
      case 'rose':
        return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
      default:
        return 'bg-slate-800/70 text-slate-300 border-white/10';
    }
  };

  return (
    <div className="space-y-4">
      {/* Controls & Platform Filter Bar */}
      <div className="glass-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {PLATFORMS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPlatform(p)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition border ${
                  platform === p
                    ? 'bg-indigo-500 text-white border-indigo-400 shadow shadow-indigo-500/25'
                    : 'bg-slate-950/60 text-slate-400 border-white/10 hover:text-white'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={polling}
            onClick={handlePollNow}
            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-500/20 to-emerald-500/20 hover:from-indigo-500/30 hover:to-emerald-500/30 border border-indigo-400/30 text-indigo-200 text-xs font-semibold inline-flex items-center gap-2 transition disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${polling ? 'animate-spin' : ''}`} />
            {polling ? 'Polling 5 Platforms...' : 'Poll Fresh Jobs Now'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void fetchJobs();
            }}
            className="lg:col-span-5 relative"
          >
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search company, role, skill (e.g. React, Stripe)..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white placeholder:text-slate-500"
            />
          </form>

          <select
            value={opportunityType}
            onChange={(e) => setOpportunityType(e.target.value as typeof opportunityType)}
            className="lg:col-span-2 px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-slate-200"
          >
            <option value="All">All Types</option>
            <option value="Internship">Internships</option>
            <option value="Full-Time">Full-Time</option>
          </select>

          <select
            value={workMode}
            onChange={(e) => setWorkMode(e.target.value as typeof workMode)}
            className="lg:col-span-2 px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-slate-200"
          >
            <option value="All">All Modes</option>
            <option value="Remote">Remote</option>
            <option value="Hybrid">Hybrid</option>
            <option value="On-Site">On-Site</option>
          </select>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as 'newest' | 'match')}
            className="lg:col-span-1.5 px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-slate-200"
          >
            <option value="newest">Newest First</option>
            <option value="match">Top Match %</option>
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

      {/* Job Feed Grid */}
      {loading ? (
        <div className="glass-card rounded-2xl p-12 text-center text-sm text-slate-400">
          Aggregating real-time listings &amp; calculating eligibility scores...
        </div>
      ) : jobs.length === 0 ? (
        <div className="glass-card rounded-2xl p-12 text-center space-y-2">
          <div className="text-sm font-semibold text-white">No matching listings found</div>
          <p className="text-xs text-slate-400">
            Try relaxing filters or toggling off &ldquo;Eligible Only&rdquo; to inspect near-miss roles.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {jobs.map((job, idx) => {
            const fresh = formatFreshness(job.posted_at);
            const matchedSet = new Set(
              job.eligibility.matchedSkills.map((s) => s.toLowerCase())
            );
            return (
              <motion.div
                key={job.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(idx * 0.02, 0.2) }}
                className={`glass-card rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-white/20 transition ${
                  !job.eligibility.isEligible ? 'opacity-80' : ''
                }`}
              >
                <div className="space-y-3">
                  {/* Top Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className="w-11 h-11 rounded-2xl flex items-center justify-center text-white font-bold text-base shrink-0 shadow-inner border border-white/15"
                        style={{ backgroundColor: job.company_logo_color || '#4f46e5' }}
                      >
                        {job.company.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-slate-300">
                            {job.company}
                          </span>
                          <PlatformBadge platform={job.platform} />
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              fresh.isJustPosted
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 animate-pulse'
                                : 'bg-white/5 text-slate-400 border-white/10'
                            }`}
                          >
                            <Clock className="w-2.5 h-2.5" />
                            {fresh.label}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-white mt-1 leading-snug">
                          {job.role_title}
                        </h3>
                      </div>
                    </div>

                    {/* Match Score Badge */}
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

                  {/* Metadata Strip */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                    <span className="text-slate-200 font-semibold">{job.stipend_or_ctc_label}</span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-500" />
                      {job.location} ({job.work_mode})
                    </span>
                    <span>{job.opportunity_type}</span>
                    <span className="font-mono text-[11px] text-slate-400">
                      Min CGPA: {Number(job.min_cgpa).toFixed(1)} • Batch:{' '}
                      {job.eligible_batches.join('/')}
                    </span>
                  </div>

                  {/* Visual Eligibility Indicator Pills */}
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
                    {job.description}
                  </p>

                  {/* Required Skills */}
                  <div className="flex flex-wrap gap-1.5">
                    {job.required_skills.map((skill) => {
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

                {/* Action Footer */}
                <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {job.applicationStatus ? (
                      <button
                        type="button"
                        onClick={() => job.applicationId && onOpenApplication(job.applicationId)}
                        className="inline-flex items-center gap-2 hover:opacity-85 transition"
                      >
                        <StatusPill status={job.applicationStatus} />
                        <span className="text-[11px] text-slate-400 underline">
                          Inspect Drawer
                        </span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                        {job.eligibility.isEligible ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                            Passes all eligibility cutoffs
                          </>
                        ) : (
                          <>Not eligible for auto-apply</>
                        )}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <a
                      href={job.apply_url}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-300 inline-flex items-center gap-1"
                    >
                      View
                      <ExternalLink className="w-3 h-3" />
                    </a>

                    {!job.applicationStatus || job.applicationStatus === 'Discovered / Queued' ? (
                      <button
                        type="button"
                        disabled={applyingId === job.id}
                        onClick={() => handleOneClickApply(job)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition disabled:opacity-60 ${
                          job.eligibility.isEligible
                            ? 'bg-indigo-500 hover:bg-indigo-400 text-white shadow shadow-indigo-500/25'
                            : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10'
                        }`}
                      >
                        {job.eligibility.matchScore >= 85 ? (
                          <Zap className="w-3.5 h-3.5" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        {applyingId === job.id
                          ? 'Applying...'
                          : job.applicationStatus === 'Discovered / Queued'
                            ? 'Approve & Apply'
                            : '1-Click Apply'}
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
