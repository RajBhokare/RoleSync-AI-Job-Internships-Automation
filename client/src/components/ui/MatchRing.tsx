import { motion } from 'framer-motion';

interface MatchRingProps {
  score: number;
  size?: number;
}

export function MatchRing({ score, size = 44 }: MatchRingProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const strokeWidth = 2.75;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  const strokeClass =
    clamped >= 85
      ? 'stroke-emerald-500 dark:stroke-emerald-400'
      : clamped >= 65
        ? 'stroke-indigo-500 dark:stroke-indigo-400'
        : 'stroke-amber-500 dark:stroke-amber-400';

  const textClass =
    clamped >= 85
      ? 'text-emerald-600 dark:text-emerald-400'
      : clamped >= 65
        ? 'text-zinc-900 dark:text-zinc-100'
        : 'text-amber-600 dark:text-amber-400';

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      title={`${clamped}% eligibility match`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          className="stroke-zinc-200 dark:stroke-white/[0.08]"
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
          className={strokeClass}
        />
      </svg>
      <span className={`absolute text-[10px] font-mono font-semibold tabular-nums ${textClass}`}>
        {clamped}%
      </span>
    </div>
  );
}
