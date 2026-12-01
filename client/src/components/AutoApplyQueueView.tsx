import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  FileEdit,
  MapPin,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { ApplicationLog, ApplicationRecord, UserProfile } from '../types';
import { PlatformBadge } from './PlatformBadge';
import { QueuePitchDrawer } from './QueuePitchDrawer';
import { MatchRing } from './ui/MatchRing';
import { SpotlightCard } from './ui/SpotlightCard';

interface AutoApplyQueueViewProps {
  profile: UserProfile;
  applications: ApplicationRecord[];
  scanning?: boolean;
  onRefreshAll: () => Promise<void>;
  onToast: (
    msg: string,
    tone?: 'success' | 'error' | 'info',
    undo?: { label: string; onClick: () => Promise<void> }
  ) => void;
}

const LOG_DOT_COLOR: Record<string, string> = {
  auto_applied: 'bg-emerald-400',
  manual_applied: 'bg-emerald-400',
  duplicate_skipped: 'bg-amber-400',
  status_synced_from_email: 'bg-indigo-400',
  status_changed: 'bg-zinc-400',
  queued: 'bg-zinc-400',
};

export function AutoApplyQueueView({
  profile,
  applications,
  scanning = false,
  onRefreshAll,
  onToast,
}: AutoApplyQueueViewProps) {
  const [logs, setLogs] = useState<ApplicationLog[]>([]);
  const [pitches, setPitches] = useState<Record<string, string>>({});
  const [optimisticHidden, setOptimisticHidden] = useState<Record<string, boolean>>({});
  const [drawerApp, setDrawerApp] = useState<ApplicationRecord | null>(null);
  const [drawerInitialTab, setDrawerInitialTab] = useState<'pitch' | 'payload'>('pitch');
  const [expandedLogIds, setExpandedLogIds] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);

  const queued = applications.filter(
    (a) => a.status === 'Discovered / Queued' && !optimisticHidden[a.id]
  );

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

  const handleApproveOne = async (appId: string, customPitch?: string) => {
    const target = applications.find((a) => a.id === appId);
    setBusyId(appId);
    setOptimisticHidden((prev) => ({ ...prev, [appId]: true }));
    if (drawerApp?.id === appId) setDrawerApp(null);

    try {
      await apiFetch(`/api/applications/${appId}/approve`, {
        method: 'POST',
        body: JSON.stringify({
          customPitch: customPitch ?? pitches[appId] ?? target?.tailored_pitch,
        }),
      });
      await onRefreshAll();
      await loadLogs();
      onToast(
        `Submitted ${target?.role_title || 'application'} at ${target?.company || 'company'}.`,
        'success',
        {
          label: 'Undo',
          onClick: async () => {
            await apiFetch(`/api/applications/${appId}/status`, {
              method: 'PATCH',
              body: JSON.stringify({ status: 'Discovered / Queued' }),
            });
            setOptimisticHidden((prev) => {
              const next = { ...prev };
              delete next[appId];
              return next;
            });
            await onRefreshAll();
            await loadLogs();
          },
        }
      );
    } catch (err) {
      setOptimisticHidden((prev) => {
        const next = { ...prev };
        delete next[appId];
        return next;
      });
      onToast(err instanceof Error ? err.message : 'Submission failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDismiss = async (appId: string) => {
    const target = applications.find((a) => a.id === appId);
    setBusyId(appId);
    setOptimisticHidden((prev) => ({ ...prev, [appId]: true }));
    if (drawerApp?.id === appId) setDrawerApp(null);

    try {
      await apiFetch(`/api/applications/${appId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'Dismissed' }),
      });
      await onRefreshAll();
      onToast(`Dismissed ${target?.company || 'listing'} from queue.`, 'info', {
        label: 'Undo',
        onClick: async () => {
          await apiFetch(`/api/applications/${appId}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status: 'Discovered / Queued' }),
          });
          setOptimisticHidden((prev) => {
            const next = { ...prev };
            delete next[appId];
            return next;
          });
          await onRefreshAll();
        },
      });
    } catch (err) {
      setOptimisticHidden((prev) => {
        const next = { ...prev };
        delete next[appId];
        return next;
      });
      onToast(err instanceof Error ? err.message : 'Dismiss failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveAll = async () => {
    setBatchBusy(true);
    try {
      const res = await apiFetch<{ approvedCount: number; skippedDuplicates: number }>(
        '/api/applications/approve-all',
        { method: 'POST' }
      );
      await onRefreshAll();
      await loadLogs();
      onToast(
        `Submitted ${res.approvedCount} queued apps (${res.skippedDuplicates} duplicates prevented).`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Batch approval failed', 'error');
    } finally {
      setBatchBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Live Scanning Shimmer Bar */}
      {scanning && (
        <div className="surface-card rounded-xl overflow-hidden">
          <div className="h-0.5 w-full bg-zinc-200 dark:bg-white/[0.06] overflow-hidden relative">
            <div className="h-full w-2/5 bg-indigo-400 animate-scan-bar rounded-full" />
          </div>
          <div className="px-4 py-2 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
            Scanning eligible opportunities against CGPA ({Number(profile.cgpa).toFixed(2)}) &amp;{' '}
            {profile.skills.length} skills...
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Clean Single-Glance Queued Cards */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                Approval Queue
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-white/[0.06] text-[11px] font-mono text-zinc-600 dark:text-zinc-300 tabular-nums">
                {queued.length}
              </span>
            </div>

            {queued.length > 0 && (
              <button
                type="button"
                disabled={batchBusy}
                onClick={handleApproveAll}
                className="px-3 py-1.5 rounded-lg btn-primary text-xs inline-flex items-center gap-1.5"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                {batchBusy ? 'Submitting...' : 'Approve All Eligible'}
              </button>
            )}
          </div>

          {queued.length === 0 ? (
            <div className="surface-card rounded-xl p-10 text-center space-y-1.5">
              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Queue is empty
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Use &ldquo;Run Scan&rdquo; in the top header or queue opportunities from the Live Feed.
              </p>
            </div>
          ) : (
            <AnimatePresence initial={false}>
              {queued.map((app) => (
                <motion.div
                  key={app.id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0, marginBottom: 0, overflow: 'hidden' }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                >
                  <SpotlightCard className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-lg flex items-center justify-center text-white text-xs font-semibold shrink-0 border border-white/10"
                          style={{ backgroundColor: app.company_logo_color || '#27272a' }}
                        >
                          {app.company.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                              {app.company}
                            </span>
                            <PlatformBadge platform={app.platform} />
                          </div>
                          <h3 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 mt-0.5 truncate">
                            {app.role_title}
                          </h3>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3" />
                              {app.location} ({app.work_mode})
                            </span>
                            <span>•</span>
                            <span className="font-mono text-zinc-700 dark:text-zinc-300">
                              {app.stipend_or_ctc_label}
                            </span>
                          </div>
                        </div>
                      </div>

                      <MatchRing score={app.match_score} size={42} />
                    </div>

                    {/* Clean single-glance actions */}
                    <div className="pt-3 mt-3 border-t border-zinc-100 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setDrawerInitialTab('pitch');
                            setDrawerApp(app);
                          }}
                          className="px-2.5 py-1.5 rounded-lg btn-secondary text-xs inline-flex items-center gap-1.5"
                        >
                          <FileEdit className="w-3.5 h-3.5" />
                          Review &amp; Edit Pitch
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDrawerInitialTab('payload');
                            setDrawerApp(app);
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-xs text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors"
                        >
                          Payload
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId === app.id}
                          onClick={() => void handleDismiss(app.id)}
                          className="px-2.5 py-1.5 rounded-lg btn-secondary text-xs inline-flex items-center gap-1 hover:text-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Dismiss
                        </button>
                        <button
                          type="button"
                          disabled={busyId === app.id}
                          onClick={() => void handleApproveOne(app.id)}
                          className="px-3 py-1.5 rounded-lg btn-primary text-xs inline-flex items-center gap-1.5"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Approve &amp; Submit
                        </button>
                      </div>
                    </div>
                  </SpotlightCard>
                </motion.div>
              ))}
            </AnimatePresence>
          )}
        </div>

        {/* Right: Vertical Activity Timeline */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Execution &amp; Deduplication Timeline
            </h2>
            <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
              {logs.length} events
            </span>
          </div>

          <div className="surface-card rounded-xl p-4 max-h-[600px] overflow-y-auto">
            {logs.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-500">
                No execution events recorded yet.
              </div>
            ) : (
              <div className="relative pl-4 space-y-4">
                {/* Vertical connecting hairline */}
                <div className="absolute left-[5px] top-2 bottom-2 w-px bg-zinc-200 dark:bg-white/[0.08]" />

                {logs.map((log) => {
                  const dotColor = LOG_DOT_COLOR[log.event_type] || 'bg-zinc-400';
                  const hasMeta = log.metadata && Object.keys(log.metadata).length > 0;
                  const expanded = Boolean(expandedLogIds[log.id]);

                  return (
                    <div key={log.id} className="relative">
                      <span
                        className={`absolute -left-[15px] top-1.5 w-2 h-2 rounded-full ring-4 ring-white dark:ring-[#111114] ${dotColor}`}
                      />
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                            {log.event_type.replace(/_/g, ' ')}
                          </span>
                          <span className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500 tabular-nums">
                            {new Date(log.created_at).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>

                        <p className="text-xs text-zinc-800 dark:text-zinc-200 leading-relaxed">
                          {log.message}
                        </p>

                        {hasMeta && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedLogIds((prev) => ({
                                ...prev,
                                [log.id]: !prev[log.id],
                              }))
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-mono text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                          >
                            {expanded ? (
                              <ChevronDown className="w-3 h-3" />
                            ) : (
                              <ChevronRight className="w-3 h-3" />
                            )}
                            {expanded ? 'Hide diff' : 'Inspect metadata'}
                          </button>
                        )}

                        {expanded && hasMeta && (
                          <pre className="mt-1.5 p-2.5 rounded-lg bg-zinc-950 text-zinc-300 border border-white/[0.08] text-[10px] font-mono overflow-x-auto">
                            {JSON.stringify(log.metadata, null, 2)}
                          </pre>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Slide-Over 480px Pitch & Payload Drawer */}
      <QueuePitchDrawer
        application={drawerApp}
        profile={profile}
        initialTab={drawerInitialTab}
        busy={drawerApp ? busyId === drawerApp.id : false}
        onClose={() => setDrawerApp(null)}
        onSaveDraft={(id, val) => setPitches((prev) => ({ ...prev, [id]: val }))}
        onApprove={handleApproveOne}
        onDismiss={handleDismiss}
      />
    </div>
  );
}
