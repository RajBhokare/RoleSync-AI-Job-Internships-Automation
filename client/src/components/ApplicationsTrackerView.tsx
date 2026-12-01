import { useState } from 'react';
import { Columns3, Download, Mail, Search, Table2 } from 'lucide-react';
import { apiFetch, getAuthToken } from '../lib/api';
import type { ApplicationRecord, ApplicationStatus } from '../types';
import { PlatformBadge, StatusPill } from './PlatformBadge';

interface ApplicationsTrackerViewProps {
  applications: ApplicationRecord[];
  initialStatusFilter?: string;
  onRefresh: () => Promise<void>;
  onOpenApplication: (appId: string) => void;
  onToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const KANBAN_COLUMNS: Array<{
  status: ApplicationStatus;
  dot: string;
}> = [
  { status: 'Discovered / Queued', dot: 'bg-zinc-400' },
  { status: 'Submitted', dot: 'bg-indigo-400' },
  { status: 'Shortlisted / OA', dot: 'bg-amber-400' },
  { status: 'Approved / Offer', dot: 'bg-emerald-400' },
  { status: 'Rejected', dot: 'bg-rose-400' },
];

export function ApplicationsTrackerView({
  applications,
  initialStatusFilter = 'All',
  onRefresh,
  onOpenApplication,
  onToast,
}: ApplicationsTrackerViewProps) {
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(initialStatusFilter);
  const [platformFilter, setPlatformFilter] = useState('All');
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const filtered = applications.filter((a) => {
    if (statusFilter !== 'All' && a.status !== statusFilter) return false;
    if (platformFilter !== 'All' && a.platform.toLowerCase() !== platformFilter.toLowerCase()) {
      return false;
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        a.company.toLowerCase().includes(q) ||
        a.role_title.toLowerCase().includes(q) ||
        a.platform.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleMoveStatus = async (appId: string, newStatus: ApplicationStatus) => {
    try {
      await apiFetch(`/api/applications/${appId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus }),
      });
      await onRefresh();
      onToast(`Moved application to ${newStatus}`, 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Status update failed', 'error');
    }
  };

  const handleExportCsv = async () => {
    try {
      const token = getAuthToken();
      const res = await fetch('/api/applications/export.csv', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Failed to export CSV');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'rolesync-applications.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onToast('Exported applications pipeline to CSV.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Export failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="surface-card rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter company or role..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg input-field text-xs"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg input-field text-xs"
          >
            <option value="All">All Statuses</option>
            {KANBAN_COLUMNS.map((c) => (
              <option key={c.status} value={c.status}>
                {c.status}
              </option>
            ))}
          </select>

          <select
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg input-field text-xs"
          >
            <option value="All">All Platforms</option>
            <option value="LinkedIn">LinkedIn</option>
            <option value="Unstop">Unstop</option>
            <option value="Internshala">Internshala</option>
            <option value="Indeed">Indeed</option>
            <option value="Glassdoor">Glassdoor</option>
            <option value="Remotive">Remotive</option>
            <option value="Arbeitnow">Arbeitnow</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="px-2.5 py-1.5 rounded-lg btn-secondary text-xs inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>

          <div className="inline-flex p-0.5 rounded-lg bg-zinc-100 dark:bg-white/[0.04] border border-zinc-200 dark:border-white/[0.08]">
          <button
            type="button"
            onClick={() => setViewMode('kanban')}
            className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              viewMode === 'kanban'
                ? 'bg-white dark:bg-[#16161B] text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            <Columns3 className="w-3.5 h-3.5" />
            Kanban
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              viewMode === 'table'
                ? 'bg-white dark:bg-[#16161B] text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            Table
          </button>
          </div>
        </div>
      </div>

      {viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
          {KANBAN_COLUMNS.map((col) => {
            const colItems = filtered.filter((a) => a.status === col.status);
            return (
              <div
                key={col.status}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (draggedId) {
                    void handleMoveStatus(draggedId, col.status);
                    setDraggedId(null);
                  }
                }}
                className="surface-card rounded-xl p-2.5 flex flex-col min-h-[420px]"
              >
                <div className="flex items-center justify-between mb-2.5 px-1.5 py-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${col.dot}`} />
                    <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 truncate">
                      {col.status}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                    {colItems.length}
                  </span>
                </div>

                <div className="space-y-2 flex-1">
                  {colItems.length === 0 ? (
                    <div className="h-20 rounded-lg border border-dashed border-zinc-200 dark:border-white/[0.06] flex items-center justify-center text-[11px] text-zinc-400">
                      Empty
                    </div>
                  ) : (
                    colItems.map((app) => (
                      <div
                        key={app.id}
                        draggable
                        onDragStart={() => setDraggedId(app.id)}
                        onClick={() => onOpenApplication(app.id)}
                        className="cursor-pointer rounded-lg bg-zinc-50/70 dark:bg-[#09090B] hover:bg-zinc-100 dark:hover:bg-[#16161B] border border-zinc-200 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/[0.16] p-3 space-y-2 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {app.company}
                          </span>
                          <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 shrink-0 tabular-nums">
                            {app.match_score}%
                          </span>
                        </div>
                        <div className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2 leading-snug">
                          {app.role_title}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                          <div className="flex items-center gap-1.5">
                            <PlatformBadge platform={app.platform} />
                            {(app.interview_round ?? 0) > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-500/10 border border-indigo-500/20 text-indigo-600 dark:text-indigo-400 text-[10px] font-mono">
                                Round {app.interview_round}
                              </span>
                            )}
                          </div>
                          {(app.email_count ?? 0) > 0 && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-[10px] font-mono">
                              <Mail className="w-2.5 h-2.5" />
                              {app.email_count}
                            </span>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="surface-card rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-white/[0.08] text-[11px] font-mono uppercase tracking-wider text-zinc-500">
                  <th className="py-2.5 px-4 font-medium">Company &amp; Role</th>
                  <th className="py-2.5 px-4 font-medium">Source</th>
                  <th className="py-2.5 px-4 font-medium">Match</th>
                  <th className="py-2.5 px-4 font-medium">Method</th>
                  <th className="py-2.5 px-4 font-medium">Emails</th>
                  <th className="py-2.5 px-4 font-medium">Stage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-white/[0.06] text-xs">
                {filtered.map((app) => (
                  <tr
                    key={app.id}
                    onClick={() => onOpenApplication(app.id)}
                    className="hover:bg-zinc-50 dark:hover:bg-[#16161B] cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="font-medium text-zinc-900 dark:text-zinc-100">
                        {app.company}
                      </div>
                      <div className="text-zinc-500 dark:text-zinc-400">{app.role_title}</div>
                    </td>
                    <td className="py-3 px-4">
                      <PlatformBadge platform={app.platform} />
                    </td>
                    <td className="py-3 px-4 font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {app.match_score}%
                    </td>
                    <td className="py-3 px-4 text-zinc-500 dark:text-zinc-400">
                      {app.apply_method === 'auto_apply' ? 'Auto' : 'Manual'}
                    </td>
                    <td className="py-3 px-4 font-mono">
                      {(app.email_count ?? 0) > 0 ? (
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                          <Mail className="w-3 h-3" /> {app.email_count}
                        </span>
                      ) : (
                        <span className="text-zinc-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center gap-2">
                        <StatusPill status={app.status} />
                        {(app.interview_round ?? 0) > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-500/10 border border-indigo-500/20 text-indigo-600 dark:text-indigo-400 text-[10px] font-mono">
                            R{app.interview_round}
                          </span>
                        )}
                        <select
                          value={app.status}
                          onChange={(e) =>
                            void handleMoveStatus(app.id, e.target.value as ApplicationStatus)
                          }
                          className="px-2 py-1 rounded-md input-field text-[11px]"
                        >
                          {KANBAN_COLUMNS.map((c) => (
                            <option key={c.status} value={c.status}>
                              {c.status}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
