import {
  Award,
  CheckCircle2,
  Clock,
  FileCheck2,
  Sparkles,
  XCircle,
  Zap,
} from 'lucide-react';
import type { ApplicationKpis } from '../types';

interface KpiSummaryBarProps {
  kpis: ApplicationKpis;
  onSelectTarget?: (tab: 'feed' | 'queue' | 'tracker', statusFilter?: string) => void;
}

export function KpiSummaryBar({ kpis, onSelectTarget }: KpiSummaryBarProps) {
  const cards = [
    {
      label: 'New Eligible Today',
      value: kpis.newEligibleToday,
      icon: Sparkles,
      tone: 'text-sky-300 bg-sky-500/10 border-sky-500/25',
      onClick: () => onSelectTarget?.('feed'),
    },
    {
      label: 'Auto-Applied',
      value: kpis.autoApplied,
      icon: Zap,
      tone: 'text-indigo-300 bg-indigo-500/10 border-indigo-500/25',
      onClick: () => onSelectTarget?.('queue'),
    },
    {
      label: 'Submitted',
      value: kpis.submitted,
      icon: FileCheck2,
      tone: 'text-blue-300 bg-blue-500/10 border-blue-500/25',
      onClick: () => onSelectTarget?.('tracker', 'Submitted'),
    },
    {
      label: 'Under Review / Assessment',
      value: kpis.underReviewAssessment,
      icon: Clock,
      tone: 'text-amber-300 bg-amber-500/10 border-amber-500/25',
      onClick: () => onSelectTarget?.('tracker', 'Shortlisted / OA'),
    },
    {
      label: 'Approved / Offers',
      value: kpis.approvedOffers,
      icon: Award,
      tone: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/25',
      onClick: () => onSelectTarget?.('tracker', 'Approved / Offer'),
    },
    {
      label: 'Rejected',
      value: kpis.rejected,
      icon: XCircle,
      tone: 'text-rose-300 bg-rose-500/10 border-rose-500/25',
      onClick: () => onSelectTarget?.('tracker', 'Rejected'),
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
      {cards.map((card) => (
        <button
          key={card.label}
          type="button"
          onClick={card.onClick}
          className="glass-card rounded-2xl p-3.5 text-left hover:border-white/25 transition group"
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[11px] font-medium text-slate-400 group-hover:text-slate-300 truncate">
              {card.label}
            </span>
            <span className={`p-1.5 rounded-lg border ${card.tone}`}>
              <card.icon className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="text-2xl font-bold text-white tabular-nums">{card.value}</div>
          <div className="mt-1 flex items-center gap-1 text-[10px] text-slate-500">
            <CheckCircle2 className="w-3 h-3 text-slate-500" />
            Live tenant metric
          </div>
        </button>
      ))}
    </div>
  );
}
