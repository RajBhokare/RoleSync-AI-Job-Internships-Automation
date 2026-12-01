import { useEffect, useState } from 'react';
import { BarChart3, CheckCircle2, Plus, RefreshCw, Target } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AnalyticsSummary, UserProfile } from '../types';

interface AnalyticsViewProps {
  profile: UserProfile;
  onProfileUpdated: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function AnalyticsView({
  profile,
  onProfileUpdated,
  onToast,
}: AnalyticsViewProps) {
  const [data, setData] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [addingSkill, setAddingSkill] = useState<string | null>(null);

  const loadAnalytics = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<AnalyticsSummary>('/api/analytics');
      setData(res);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load analytics', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAnalytics();
  }, [profile.skills.length]);

  const handleAddSkillToProfile = async (skill: string) => {
    const alreadyHas = profile.skills.some((s) => s.toLowerCase() === skill.toLowerCase());
    if (alreadyHas) return;
    setAddingSkill(skill);
    try {
      await apiFetch('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          skills: [...profile.skills, skill],
        }),
      });
      await onProfileUpdated();
      await loadAnalytics();
      onToast(`Added ${skill} to your verified skills and recalculated matches.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update skills', 'error');
    } finally {
      setAddingSkill(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 surface-card rounded-xl p-6 h-72 animate-pulse" />
        <div className="lg:col-span-5 surface-card rounded-xl p-6 h-72 animate-pulse" />
      </div>
    );
  }

  if (!data) return null;

  const maxFunnel = Math.max(1, ...data.funnel.map((f) => f.count));

  return (
    <div className="space-y-4">
      {/* Header Summary Strip */}
      <div className="surface-card rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200 dark:border-white/[0.08] flex items-center justify-center">
            <BarChart3 className="w-4 h-4 text-zinc-700 dark:text-zinc-200" />
          </div>
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Rejection &amp; Skill-Gap Intelligence
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Conversion funnel across platforms plus top missing skills blocking near-match roles.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
              Callback Rate
            </div>
            <div className="text-sm font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {data.totals.responseRate}%
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            className="px-3 py-1.5 rounded-lg btn-secondary text-xs inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Conversion Funnel */}
        <div className="lg:col-span-6 surface-card rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider font-mono text-zinc-500">
              Conversion Funnel
            </h3>
            <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
              {data.totals.eligibleJobsCount} eligible / {data.totals.activeLiveJobs} live
            </span>
          </div>

          <div className="space-y-3">
            {data.funnel.map((step) => {
              const pct = Math.max(4, Math.round((step.count / maxFunnel) * 100));
              const dotColor =
                step.stage === 'Offer'
                  ? 'bg-emerald-400'
                  : step.stage === 'OA / Assessment' || step.stage === 'Interview'
                    ? 'bg-amber-400'
                    : step.stage === 'Rejected'
                      ? 'bg-rose-400'
                      : 'bg-indigo-400';

              return (
                <div key={step.stage} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 text-zinc-700 dark:text-zinc-300 font-medium">
                      <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                      {step.stage}
                    </span>
                    <span className="font-mono text-zinc-900 dark:text-zinc-100 tabular-nums font-medium">
                      {step.count}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-zinc-100 dark:bg-white/[0.05] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${dotColor} transition-all duration-300`}
                      style={{ width: `${step.count === 0 ? 0 : pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Top 5 Blocking Skills Checklist */}
        <div className="lg:col-span-6 surface-card rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Target className="w-3.5 h-3.5 text-amber-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider font-mono text-zinc-500">
                Top 5 Blocking Skills
              </h3>
            </div>
            <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
              {data.totals.nearMatchJobsCount} near-match roles (55–84%)
            </span>
          </div>

          {data.topBlockingSkills.length === 0 ? (
            <div className="rounded-lg bg-zinc-50 dark:bg-[#09090B] border border-zinc-200 dark:border-white/[0.08] p-6 text-center space-y-1.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 mx-auto" />
              <div className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
                No major skill bottlenecks detected
              </div>
              <p className="text-[11px] text-zinc-500">
                Your current skill tags cover requirements across active listings cleanly.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {data.topBlockingSkills.map((item, idx) => {
                const alreadyOwned = profile.skills.some(
                  (s) => s.toLowerCase() === item.skill.toLowerCase()
                );
                return (
                  <div
                    key={item.skill}
                    className="rounded-lg bg-zinc-50/70 dark:bg-[#09090B] border border-zinc-200 dark:border-white/[0.08] p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono text-zinc-400">#{idx + 1}</span>
                        <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          {item.skill}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[10px] font-mono tabular-nums">
                          {item.nearMatchMentions} roles
                          {item.rejectedMentions > 0 ? ` • ${item.rejectedMentions} rej` : ''}
                        </span>
                      </div>
                      {item.sampleCompanies.length > 0 && (
                        <div className="text-[11px] text-zinc-500 truncate">
                          Requested by {item.sampleCompanies.join(', ')}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={alreadyOwned || addingSkill === item.skill}
                      onClick={() => void handleAddSkillToProfile(item.skill)}
                      className="px-2.5 py-1.5 rounded-lg btn-secondary text-[11px] inline-flex items-center gap-1 shrink-0 disabled:opacity-50"
                    >
                      <Plus className="w-3 h-3" />
                      {alreadyOwned
                        ? 'Added'
                        : addingSkill === item.skill
                          ? 'Saving...'
                          : 'Add if Known'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Platform Breakdown */}
      <div className="surface-card rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-white/[0.08] flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider font-mono text-zinc-500">
            Response Rate by Platform
          </h3>
          <span className="text-[11px] font-mono text-zinc-400">
            Active &amp; tracked applications
          </span>
        </div>
        {data.platformBreakdown.length === 0 ? (
          <div className="p-6 text-center text-xs text-zinc-500">
            Submit or queue applications to measure response rates across platforms.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-white/[0.08] text-[11px] font-mono uppercase tracking-wider text-zinc-500">
                  <th className="py-2.5 px-5 font-medium">Platform</th>
                  <th className="py-2.5 px-4 font-medium">Tracked</th>
                  <th className="py-2.5 px-4 font-medium">Submitted</th>
                  <th className="py-2.5 px-4 font-medium">OA / Interview</th>
                  <th className="py-2.5 px-4 font-medium">Offers</th>
                  <th className="py-2.5 px-4 font-medium">Rejected</th>
                  <th className="py-2.5 px-5 font-medium text-right">Response Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-white/[0.06] text-xs font-mono tabular-nums">
                {data.platformBreakdown.map((row) => (
                  <tr key={row.platform} className="hover:bg-zinc-50 dark:hover:bg-[#16161B]">
                    <td className="py-2.5 px-5 font-sans font-medium text-zinc-900 dark:text-zinc-100">
                      {row.platform}
                    </td>
                    <td className="py-2.5 px-4 text-zinc-600 dark:text-zinc-300">{row.total}</td>
                    <td className="py-2.5 px-4 text-zinc-600 dark:text-zinc-300">{row.submitted}</td>
                    <td className="py-2.5 px-4 text-amber-600 dark:text-amber-400">
                      {row.shortlisted}
                    </td>
                    <td className="py-2.5 px-4 text-emerald-600 dark:text-emerald-400">
                      {row.offers}
                    </td>
                    <td className="py-2.5 px-4 text-rose-500 dark:text-rose-400">{row.rejected}</td>
                    <td className="py-2.5 px-5 text-right font-semibold text-zinc-900 dark:text-zinc-100">
                      {row.responseRate}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
