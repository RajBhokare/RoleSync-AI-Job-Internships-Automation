import type { JobOpportunityType, JobWorkMode, PlatformSlug } from '../../types/domain.js';

export interface IngestedJobCandidate {
  platform: PlatformSlug;
  external_id: string;
  apply_url: string;
  verified_apply_url?: string;
  link_verified_at?: string;
  title: string;
  company_name: string;
  company_logo?: string | null;
  company_logo_color?: string;
  opportunity_type: JobOpportunityType;
  work_mode: JobWorkMode;
  locations: string[];
  compensation: string;
  compensation_monthly_equiv?: number;
  compensation_annual_equiv?: number;
  required_skills: string[];
  min_cgpa?: number | null;
  no_active_backlogs_required?: boolean;
  eligible_batches?: string[];
  description_snippet: string;
  posted_at: string;
  expires_at: string;
}

const KNOWN_TECH_SKILLS: Array<{ label: string; rx: RegExp }> = [
  { label: 'React', rx: /\breact(\.?js)?\b/i },
  { label: 'TypeScript', rx: /\btypescript\b/i },
  { label: 'JavaScript', rx: /\bjavascript\b/i },
  { label: 'Next.js', rx: /\bnext(\.?js)?\b/i },
  { label: 'Node.js', rx: /\bnode(\.?js)?\b/i },
  { label: 'Express.js', rx: /\bexpress(\.?js)?\b/i },
  { label: 'Python', rx: /\bpython\b/i },
  { label: 'Java', rx: /\bjava\b(?!script)/i },
  { label: 'C++', rx: /\bc\+\+\b/i },
  { label: 'Go', rx: /\bgolang\b/i },
  { label: 'Rust', rx: /\brust\b/i },
  { label: 'PostgreSQL', rx: /\bpostgres(ql)?\b/i },
  { label: 'MySQL', rx: /\bmysql\b/i },
  { label: 'MongoDB', rx: /\bmongodb\b/i },
  { label: 'SQL', rx: /\bsql\b/i },
  { label: 'Redis', rx: /\bredis\b/i },
  { label: 'Docker', rx: /\bdocker\b/i },
  { label: 'Kubernetes', rx: /\bkubernetes\b|\bk8s\b/i },
  { label: 'AWS', rx: /\baws\b|amazon web services/i },
  { label: 'GCP', rx: /\bgcp\b|google cloud/i },
  { label: 'Tailwind CSS', rx: /\btailwind/i },
  { label: 'REST APIs', rx: /\brest(\s*apis?)?\b/i },
  { label: 'GraphQL', rx: /\bgraphql\b/i },
  { label: 'Git', rx: /\bgit\b/i },
  { label: 'FastAPI', rx: /\bfastapi\b/i },
  { label: 'Django', rx: /\bdjango\b/i },
  { label: 'Spring Boot', rx: /\bspring\s*boot\b/i },
  { label: 'Flutter', rx: /\bflutter\b/i },
  { label: 'Machine Learning', rx: /\bmachine learning\b/i },
  { label: 'LLMs', rx: /\bllms?\b|\bgenerative ai\b/i },
  { label: 'Figma', rx: /\bfigma\b/i },
  { label: 'HTML/CSS', rx: /\bhtml\b|\bcss\b/i },
  { label: 'Data Structures & Algorithms', rx: /\bdata structures\b|\bdsa\b/i },
  { label: 'System Design', rx: /\bsystem design\b/i },
];

export function extractSkillsFromText(text: string): string[] {
  const found: string[] = [];
  for (const s of KNOWN_TECH_SKILLS) {
    if (s.rx.test(text)) {
      found.push(s.label);
    }
  }
  return found;
}

const PALETTE = ['#4f46e5', '#2563eb', '#0ea5e9', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899', '#06b6d4'];

export function pickBrandColor(companyName: string): string {
  let hash = 0;
  for (let i = 0; i < companyName.length; i++) {
    hash = (hash * 31 + companyName.charCodeAt(i)) | 0;
  }
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

export function isFutureTimestamp(isoOrDate: string | Date): boolean {
  const ts = new Date(isoOrDate).getTime();
  return Number.isFinite(ts) && ts > Date.now();
}

export function addDaysIso(baseIso: string, days: number): string {
  const baseMs = new Date(baseIso).getTime();
  const safeMs = Number.isFinite(baseMs) ? baseMs : Date.now();
  return new Date(safeMs + days * 86_400_000).toISOString();
}

export async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  let idx = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await worker(items[current]);
    }
  });
  await Promise.all(runners);
  return results;
}
