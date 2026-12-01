import type { ApplicationStatus, EmailCategory, PlatformName, PlatformSlug } from '../types';

const PLATFORM_STYLES: Record<PlatformSlug, { label: string; style: string; dot: string }> = {
  linkedin: {
    label: 'LinkedIn',
    style: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    dot: 'bg-sky-400',
  },
  unstop: {
    label: 'Unstop',
    style: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
    dot: 'bg-indigo-400',
  },
  internshala: {
    label: 'Internshala',
    style: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    dot: 'bg-cyan-400',
  },
  indeed: {
    label: 'Indeed',
    style: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
    dot: 'bg-blue-400',
  },
  glassdoor: {
    label: 'Glassdoor',
    style: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    dot: 'bg-emerald-400',
  },
  remotive: {
    label: 'Remotive',
    style: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
    dot: 'bg-teal-400',
  },
  arbeitnow: {
    label: 'Arbeitnow',
    style: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    dot: 'bg-violet-400',
  },
  himalayas: {
    label: 'Himalayas',
    style: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    dot: 'bg-amber-400',
  },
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
  const meta = PLATFORM_STYLES[slug];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wide border ${meta.style}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}

const STATUS_STYLES: Record<ApplicationStatus, string> = {
  'Discovered / Queued': 'bg-slate-500/15 text-slate-300 border-slate-500/30',
  Submitted: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  'Shortlisted / OA': 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  'Approved / Offer': 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  Rejected: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  Dismissed: 'bg-slate-800/70 text-slate-400 border-white/10',
};

export function StatusPill({ status }: { status: ApplicationStatus }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
        STATUS_STYLES[status] || STATUS_STYLES['Discovered / Queued']
      }`}
    >
      {status}
    </span>
  );
}

const EMAIL_CAT_META: Record<EmailCategory, { label: string; style: string }> = {
  APPLICATION_RECEIPT: {
    label: 'Application Receipt',
    style: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  },
  OA_ASSESSMENT: {
    label: 'OA / Coding Test',
    style: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  INTERVIEW_INVITE: {
    label: 'Interview Invite',
    style: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  },
  OFFER_LETTER: {
    label: 'Offer Letter',
    style: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  REJECTION_NOTICE: {
    label: 'Rejection Notice',
    style: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  },
};

export function EmailCategoryPill({ category }: { category: EmailCategory }) {
  const meta = EMAIL_CAT_META[category];
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${meta.style}`}
    >
      {meta.label}
    </span>
  );
}
