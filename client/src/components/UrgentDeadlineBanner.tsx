import { useEffect, useState } from 'react';
import { Clock, ExternalLink, Mail } from 'lucide-react';
import type { FilteredEmail } from '../types';

interface UrgentDeadlineBannerProps {
  deadlines: FilteredEmail[];
  onOpenInbox: () => void;
}

function formatCountdown(deadlineIso: string, nowMs: number): string {
  const diff = Math.max(0, new Date(deadlineIso).getTime() - nowMs);
  const totalSeconds = Math.floor(diff / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return `${String(hours).padStart(2, '0')}h:${String(mins).padStart(2, '0')}m:${String(secs).padStart(2, '0')}s`;
}

export function UrgentDeadlineBanner({ deadlines, onOpenInbox }: UrgentDeadlineBannerProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (deadlines.length === 0) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [deadlines.length]);

  const active = deadlines.filter(
    (d) => d.extracted_deadline && new Date(d.extracted_deadline).getTime() > nowMs
  );
  if (active.length === 0) return null;

  const top = active[0];
  const company = top.app_company || top.detected_company || 'Hiring Team';
  const label = top.deadline_label || top.subject;

  return (
    <div className="surface-card rounded-xl px-4 py-2.5 border-amber-500/30 dark:border-amber-500/25 bg-amber-500/[0.04] flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[11px] font-medium">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
          Urgent Deadline
        </span>
        <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
          {company}
        </span>
        <span className="text-xs text-zinc-600 dark:text-zinc-400 truncate">{label}</span>
        {active.length > 1 && (
          <span className="text-[11px] font-mono text-zinc-400">
            +{active.length - 1} more
          </span>
        )}
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {top.extracted_deadline && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-zinc-900/5 dark:bg-white/[0.05] border border-zinc-200 dark:border-white/[0.08] font-mono text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
            <Clock className="w-3 h-3" />
            {formatCountdown(top.extracted_deadline, nowMs)}
          </span>
        )}

        <button
          type="button"
          onClick={onOpenInbox}
          className="px-2.5 py-1 rounded-lg btn-secondary text-xs inline-flex items-center gap-1.5"
        >
          <Mail className="w-3.5 h-3.5" />
          Inbox
        </button>

        {top.action_link && (
          <a
            href={top.action_link}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1 rounded-lg btn-primary text-xs inline-flex items-center gap-1.5"
          >
            Start Test ↗
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>
    </div>
  );
}
