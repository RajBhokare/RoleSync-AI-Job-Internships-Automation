import type { ApplicationStatus, EmailCategory, PlatformName, PlatformSlug } from '../types';

const PLATFORM_DOT: Record<PlatformSlug, { label: string; dot: string }> = {
  linkedin: { label: 'LinkedIn', dot: 'bg-sky-400' },
  unstop: { label: 'Unstop', dot: 'bg-indigo-400' },
  internshala: { label: 'Internshala', dot: 'bg-cyan-400' },
  indeed: { label: 'Indeed', dot: 'bg-blue-400' },
  glassdoor: { label: 'Glassdoor', dot: 'bg-emerald-400' },
  remotive: { label: 'Remotive', dot: 'bg-teal-400' },
  arbeitnow: { label: 'Arbeitnow', dot: 'bg-violet-400' },
  himalayas: { label: 'Himalayas', dot: 'bg-amber-400' },
};

export function normalizePlatformSlug(platform: PlatformName | PlatformSlug | string): PlatformSlug {
  const lower = platform.toLowerCase();
  if (lower === 'linkedin') return 'linkedin';
  if (lower === 'unstop') return 'unstop';
  if (lower === 'internshala') return 'internshala';
  if (lower === 'indeed') return 'indeed';
  if (lower === 'remotive') return 'remotive';
  if (lower === 'arbeitnow') return 'arbeitnow';
  if (lower === 'himalayas') return 'himalayas';
  return 'glassdoor';
}

export function PlatformBadge({ platform }: { platform: PlatformName | PlatformSlug | string }) {
  const slug = normalizePlatformSlug(platform);
  const meta = PLATFORM_DOT[slug];
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium bg-zinc-100 dark:bg-white/[0.04] text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.08]">
      <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}

const STATUS_STYLES: Record<ApplicationStatus, { style: string; dot: string }> = {
  'Discovered / Queued': {
    style: 'bg-zinc-100 dark:bg-white/[0.05] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-white/10',
    dot: 'bg-zinc-400',
  },
  Submitted: {
    style: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20',
    dot: 'bg-indigo-400',
  },
  'Shortlisted / OA': {
    style: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
    dot: 'bg-amber-400',
  },
  'Approved / Offer': {
    style: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
    dot: 'bg-emerald-400',
  },
  Rejected: {
    style: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
    dot: 'bg-rose-400',
  },
  Dismissed: {
    style: 'bg-zinc-100 dark:bg-white/[0.03] text-zinc-500 border-zinc-200 dark:border-white/[0.06]',
    dot: 'bg-zinc-500',
  },
};

export function StatusPill({ status }: { status: ApplicationStatus }) {
  const meta = STATUS_STYLES[status] || STATUS_STYLES['Discovered / Queued'];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium border ${meta.style}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
      {status}
    </span>
  );
}

const EMAIL_CAT_META: Record<EmailCategory, { label: string; style: string; dot: string }> = {
  APPLICATION_RECEIPT: {
    label: 'Receipt',
    style: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20',
    dot: 'bg-indigo-400',
  },
  OA_ASSESSMENT: {
    label: 'OA / Test',
    style: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
    dot: 'bg-amber-400',
  },
  INTERVIEW_INVITE: {
    label: 'Interview',
    style: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20',
    dot: 'bg-indigo-400',
  },
  OFFER_LETTER: {
    label: 'Offer',
    style: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
    dot: 'bg-emerald-400',
  },
  REJECTION_NOTICE: {
    label: 'Rejection',
    style: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
    dot: 'bg-rose-400',
  },
};

export function EmailCategoryPill({ category }: { category: EmailCategory }) {
  const meta = EMAIL_CAT_META[category];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium border ${meta.style}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}
