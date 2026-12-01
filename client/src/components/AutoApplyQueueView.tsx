import { useEffect, useState } from 'react';
import {
  Activity,
  Check,
  CheckCheck,
  Pause,
  Play,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { ApplicationLog, ApplicationRecord, UserProfile } from '../types';
import { PlatformBadge } from './PlatformBadge';

interface AutoApplyQueueViewProps {
  profile: UserProfile;
  applications: ApplicationRecord[];
  onRefreshAll: () => Promise<void>;
  onOpenApplication: (appId: string) => void;
  onToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function AutoApplyQueueView({
  profile,
  applications,
  onRefreshAll,
  onOpenApplication,
  onToast,
}: AutoApplyQueueViewProps) {
  const [logs, setLogs] = useState<ApplicationLog[]>([]);
  const [pitches, setPitches] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [runningScan, setRunningScan] = useState(false);

  const queued = applications.filter((a) => a.status === 'Discovered / Queued');

  const loadLogs = async () => {
    try {
      const res = await apiFetch<{ logs: ApplicationLog[] }>('/api/applications/logs');
      setLogs(res.logs);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadLogs();
  }, [applications.length]);

  const togglePause = async () => {
    try {
      await apiFetch('/api/profile/automation', {
        method: 'PATCH',
        body: JSON.stringify({ auto_apply_paused: !profile.auto_apply_paused }),
      });
      await onRefreshAll();
      onToast(
        !profile.auto_apply_paused ? 'Auto-Apply paused globally.' : 'Auto-Apply resumed!',
        'info'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to toggle pause', 'error');
    }
  };

  const toggleMode = async (mode: 'auto_apply' | 'queue_approval') => {
    try {
      await apiFetch('/api/profile/automation', {
        method: 'PATCH',
        body: JSON.stringify({ automation_mode: mode }),
      });
      await onRefreshAll();
      onToast(
        mode === 'auto_apply'
          ? `Switched to Auto-Apply (≥${profile.auto_apply_threshold}% match)`
          : 'Switched to Queue for 1-Click Approval',
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update mode', 'error');
    }
  };

  const handleRunScan = async () => {
    setRunningScan(true);
    try {
      const res = await apiFetch<{
        summary: { autoAppliedCount: number; queuedCount: number; skippedDuplicates: number };
      }>('/api/applications/run-auto-apply', { method: 'POST' });
      await onRefreshAll();
      await loadLogs();
      onToast(
        `Worker finished: ${res.summary.autoAppliedCount} auto-applied, ${res.summary.queuedCount} queued, ${res.summary.skippedDuplicates} duplicates prevented.`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Auto-Apply scan failed', 'error');
    } finally {
      setRunningScan(false);
    }
  };

  const handleApproveOne = async (app: ApplicationRecord) => {
    setBusyId(app.id);
    try {
      await apiFetch(`/api/applications/${app.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ customPitch: pitches[app.id] ?? app.tailored_pitch }),
      });
      await onRefreshAll();
      await loadLogs();
      onToast(`Submitted application to ${app.company}!`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Approval failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDismiss = async (app: ApplicationRecord) => {
    setBusyId(app.id);
    try {
      await apiFetch(`/api/applications/${app.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'Dismissed' }),
      });
      await onRefreshAll();
      onToast(`Dismissed ${app.company} from queue.`, 'info');
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveAll = async () => {
    setRunningScan(true);
    try {
      const res = await apiFetch<{ approvedCount: number; skippedDuplicates: number }>(
        '/api/applications/approve-all',
        { method: 'POST' }
      );
      await onRefreshAll();
      await loadLogs();
      onToast(
        `Batch submitted ${res.approvedCount} queued apps (${res.skippedDuplicates} duplicates skipped).`,
        'success'
      );
    } finally {
      setRunningScan(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Global Automation Control Header */}
      <div className="glass-card rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-bold text-white">Automation Engine &amp; Queue</h2>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                profile.auto_apply_paused
                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
              }`}
            >
              {profile.auto_apply_paused ? 'Paused' : 'Active'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Maps your verified skills, CGPA ({Number(profile.cgpa).toFixed(2)}), resume v
            {profile.resume_version}, and 3-sentence pitch with cross-platform deduplication.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-xl bg-slate-950/70 border border-white/10">
            <button
              type="button"
              onClick={() => toggleMode('auto_apply')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                profile.automation_mode === 'auto_apply'
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Auto-Apply ≥{profile.auto_apply_threshold}%
            </button>
            <button
              type="button"
              onClick={() => toggleMode('queue_approval')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                profile.automation_mode === 'queue_approval'
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Queue All
            </button>
          </div>

          <button
            type="button"
            onClick={togglePause}
            className={`px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition ${
              profile.auto_apply_paused
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                : 'bg-amber-500/15 border-amber-500/30 text-amber-300'
            }`}
          >
            {profile.auto_apply_paused ? (
              <>
                <Play className="w-3.5 h-3.5" /> Resume Auto-Apply
              </>
            ) : (
              <>
                <Pause className="w-3.5 h-3.5" /> Pause Auto-Apply
              </>
            )}
          </button>

          <button
            type="button"
            disabled={runningScan}
            onClick={handleRunScan}
            className="px-3.5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition disabled:opacity-60"
          >
            <Zap className="w-3.5 h-3.5" />
            {runningScan ? 'Running...' : 'Run Auto-Apply Scan'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Queued Approvals Column */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">
              Queued for 1-Click Approval ({queued.length})
            </h3>
            {queued.length > 0 && (
              <button
                type="button"
                disabled={runningScan}
                onClick={handleApproveAll}
                className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Approve All Eligible
              </button>
            )}
          </div>

          {queued.length === 0 ? (
            <div className="glass-card rounded-2xl p-8 text-center text-xs text-slate-400">
              Your approval queue is clear! Click &ldquo;Run Auto-Apply Scan&rdquo; or poll fresh jobs from the Live Feed.
            </div>
          ) : (
            queued.map((app) => (
              <div key={app.id} className="glass-card rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-300">{app.company}</span>
                      <PlatformBadge platform={app.platform} />
                      <span className="text-xs font-mono text-indigo-300">
                        {app.match_score}% match
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-white mt-1">{app.role_title}</h4>
                    <div className="text-[11px] text-slate-400">
                      {app.stipend_or_ctc_label} • {app.location} ({app.work_mode})
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenApplication(app.id)}
                    className="text-[11px] text-indigo-300 hover:underline shrink-0"
                  >
                    Inspect Payload
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-indigo-400" />
                    Editable Tailored 3-Sentence Pitch
                  </label>
                  <textarea
                    rows={3}
                    value={pitches[app.id] ?? app.tailored_pitch}
                    onChange={(e) => setPitches({ ...pitches, [app.id]: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-slate-200 leading-relaxed"
                  />
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={busyId === app.id}
                    onClick={() => handleDismiss(app)}
                    className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-rose-500/15 border border-white/10 hover:border-rose-500/30 text-xs text-slate-300 hover:text-rose-200 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Dismiss
                  </button>
                  <button
                    type="button"
                    disabled={busyId === app.id}
                    onClick={() => handleApproveOne(app)}
                    className="px-4 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {busyId === app.id ? 'Submitting...' : '1-Click Approve & Submit'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Execution Log Column */}
        <div className="lg:col-span-5 space-y-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400" />
            Execution &amp; Deduplication Log
          </h3>
          <div className="glass-card rounded-2xl p-4 max-h-[560px] overflow-y-auto space-y-2.5">
            {logs.length === 0 ? (
              <div className="text-xs text-slate-400 py-6 text-center">
                No automation events recorded yet.
              </div>
            ) : (
              logs.map((log) => (
                <div
                  key={log.id}
                  className="p-3 rounded-xl bg-slate-950/60 border border-white/10 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider border ${
                        log.event_type === 'auto_applied'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : log.event_type === 'duplicate_skipped'
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            : log.event_type === 'status_synced_from_email'
                              ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                              : 'bg-white/5 text-slate-300 border-white/10'
                      }`}
                    >
                      {log.event_type.replace(/_/g, ' ')}
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {new Date(log.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                  <div className="text-slate-200 leading-relaxed">{log.message}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
