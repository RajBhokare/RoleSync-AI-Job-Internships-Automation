import { useEffect, useRef, useState } from 'react';
import { animate } from 'framer-motion';
import type { ApplicationKpis } from '../types';

interface KpiSummaryBarProps {
  kpis: ApplicationKpis;
  onSelectTarget?: (tab: 'feed' | 'queue' | 'tracker', statusFilter?: string) => void;
}

function AnimatedNumber({ value }: { value: number }) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const controls = animate(prevRef.current, value, {
      duration: 0.45,
      ease: 'easeOut',
      onUpdate: (latest) => setDisplay(Math.round(latest)),
    });
    prevRef.current = value;
    return () => controls.stop();
  }, [value]);

  return <span className="tabular-nums font-mono">{display}</span>;
}

export function KpiSummaryBar({ kpis, onSelectTarget }: KpiSummaryBarProps) {
  const items = [
    {
      label: 'New Eligible',
      value: kpis.newEligibleToday,
      sub: `+${kpis.newEligibleToday} today`,
      dot: 'bg-emerald-400',
      onClick: () => onSelectTarget?.('feed'),
    },
    {
      label: 'Auto-Applied',
      value: kpis.autoApplied,
      sub: `${kpis.queued} in queue`,
      dot: 'bg-indigo-400',
      onClick: () => onSelectTarget?.('queue'),
    },
    {
      label: 'Submitted',
      value: kpis.submitted,
      sub: 'Active apps',
      dot: 'bg-indigo-400',
      onClick: () => onSelectTarget?.('tracker', 'Submitted'),
    },
    {
      label: 'Assessment / OA',
      value: kpis.underReviewAssessment,
      sub: 'Shortlisted',
      dot: 'bg-amber-400',
      onClick: () => onSelectTarget?.('tracker', 'Shortlisted / OA'),
    },
    {
      label: 'Offers',
      value: kpis.approvedOffers,
      sub: 'Approved',
      dot: 'bg-emerald-400',
      onClick: () => onSelectTarget?.('tracker', 'Approved / Offer'),
    },
    {
      label: 'Rejected',
      value: kpis.rejected,
      sub: 'Closed',
      dot: 'bg-rose-400',
      onClick: () => onSelectTarget?.('tracker', 'Rejected'),
    },
  ];

  return (
    <div className="surface-card rounded-xl overflow-hidden grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 divide-y md:divide-y-0 md:divide-x divide-zinc-200 dark:divide-white/[0.08]">
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          onClick={item.onClick}
          className="py-3.5 px-4 text-left hover:bg-zinc-50 dark:hover:bg-[#16161B] transition-colors group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 group-hover:text-zinc-800 dark:group-hover:text-zinc-200 truncate">
              {item.label}
            </span>
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${item.dot}`} />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              <AnimatedNumber value={item.value} />
            </span>
            <span className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 truncate">
              {item.sub}
            </span>
          </div>
        </button>
      ))}
    </div>
  );
}
