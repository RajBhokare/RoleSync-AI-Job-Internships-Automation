import type { ApplicationStatus, EmailCategory, PlatformName } from '../types';

const PLATFORM_STYLES: Record<PlatformName, string> = {
  LinkedIn: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  Internshala: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  Unstop: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  Indeed: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  Glassdoor: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
};

export function PlatformBadge({ platform }: { platform: PlatformName }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wide border ${
        PLATFORM_STYLES[platform] || 'bg-slate-800 text-slate-300 border-white/10'
      }`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-85" />
      {platform}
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
