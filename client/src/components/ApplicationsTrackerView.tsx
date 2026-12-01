import { useState } from 'react';
import { Columns3, Mail, Search, Table2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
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
  accent: string;
  dot: string;
}> = [
  { status: 'Discovered / Queued', accent: 'border-slate-500/30', dot: 'bg-slate-400' },
  { status: 'Submitted', accent: 'border-indigo-500/30', dot: 'bg-indigo-400' },
  { status: 'Shortlisted / OA', accent: 'border-amber-500/30', dot: 'bg-amber-400' },
  { status: 'Approved / Offer', accent: 'border-emerald-500/30', dot: 'bg-emerald-400' },
  { status: 'Rejected', accent: 'border-rose-500/30', dot: 'bg-rose-400' },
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
    if (platformFilter !== 'All' && a.platform !== platformFilter) return false;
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

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter company or role..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-slate-200"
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
            className="px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-slate-200"
          >
            <option value="All">All Platforms</option>
            <option value="LinkedIn">LinkedIn</option>
            <option value="Internshala">Internshala</option>
            <option value="Unstop">Unstop</option>
            <option value="Indeed">Indeed</option>
            <option value="Glassdoor">Glassdoor</option>
          </select>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-slate-950/70 border border-white/10">
          <button
            type="button"
            onClick={() => setViewMode('kanban')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition ${
              viewMode === 'kanban' ? 'bg-indigo-500 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Columns3 className="w-3.5 h-3.5" />
            Kanban
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition ${
              viewMode === 'table' ? 'bg-indigo-500 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            Table
          </button>
        </div>
      </div>

      {viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3.5">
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
                className={`glass-card rounded-2xl p-3 flex flex-col min-h-[420px] border-t-2 ${col.accent}`}
              >
                <div className="flex items-center justify-between mb-3 px-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${col.dot}`} />
                    <span className="text-xs font-bold text-white truncate">{col.status}</span>
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-white/5 text-slate-300">
                    {colItems.length}
                  </span>
                </div>

                <div className="space-y-2.5 flex-1">
                  {colItems.length === 0 ? (
                    <div className="h-24 rounded-xl border border-dashed border-white/10 flex items-center justify-center text-[11px] text-slate-500 text-center px-3">
                      Drop cards here
                    </div>
                  ) : (
                    colItems.map((app) => (
                      <div
                        key={app.id}
                        draggable
                        onDragStart={() => setDraggedId(app.id)}
                        onClick={() => onOpenApplication(app.id)}
                        className="cursor-pointer rounded-xl bg-slate-950/75 hover:bg-slate-900/90 border border-white/10 hover:border-indigo-400/40 p-3 space-y-2 transition group"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white truncate">
                            {app.company}
                          </span>
                          <span className="text-[10px] font-mono text-emerald-300 shrink-0">
                            {app.match_score}%
                          </span>
                        </div>
                        <div className="text-xs text-slate-300 font-medium line-clamp-2 leading-snug">
                          {app.role_title}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                          <PlatformBadge platform={app.platform} />
                          {(app.email_count ?? 0) > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-semibold">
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
        <div className="glass-card rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400 bg-slate-950/40">
                  <th className="py-3 px-4">Company &amp; Role</th>
                  <th className="py-3 px-4">Platform</th>
                  <th className="py-3 px-4">Match</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Emails</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-xs">
                {filtered.map((app) => (
                  <tr
                    key={app.id}
                    onClick={() => onOpenApplication(app.id)}
                    className="hover:bg-white/5 cursor-pointer transition"
                  >
                    <td className="py-3 px-4">
                      <div className="font-semibold text-white">{app.company}</div>
                      <div className="text-slate-400">{app.role_title}</div>
                    </td>
                    <td className="py-3 px-4">
                      <PlatformBadge platform={app.platform} />
                    </td>
                    <td className="py-3 px-4 font-mono text-emerald-300 font-semibold">
                      {app.match_score}%
                    </td>
                    <td className="py-3 px-4 text-slate-300">
                      {app.apply_method === 'auto_apply' ? 'Auto-Apply' : '1-Click'}
                    </td>
                    <td className="py-3 px-4">
                      {(app.email_count ?? 0) > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          <Mail className="w-3 h-3" /> {app.email_count}
                        </span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center gap-2">
                        <StatusPill status={app.status} />
                        <select
                          value={app.status}
                          onChange={(e) =>
                            void handleMoveStatus(app.id, e.target.value as ApplicationStatus)
                          }
                          className="px-2 py-1 rounded-lg bg-slate-950 border border-white/10 text-[11px] text-slate-300"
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
