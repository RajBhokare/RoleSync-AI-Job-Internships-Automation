import { env } from '../../config/env.js';
import type { JobOpportunityType, JobWorkMode } from '../../types/domain.js';
import { isTechRelevantListing } from './domainFilter.js';
import {
  addDaysIso,
  extractSkillsFromText,
  isFutureTimestamp,
  runWithConcurrency,
  type IngestedJobCandidate,
} from './types.js';
import { verifyAndNormalizeApplyUrl } from './urlVerifier.js';

interface UnstopOpportunityItem {
  id: number | string;
  title?: string;
  status?: string;
  regn_open?: number;
  end_date?: string;
  approved_date?: string;
  updated_at?: string;
  organisation?: { name?: string };
  logoUrl2?: string;
  seo_url?: string;
  public_url?: string;
  locations?: Array<string | { city?: string; location?: string }>;
  required_skills?: Array<{ skill_name?: string; skill?: string }>;
  details?: string;
  jobDetail?: {
    min_salary?: number | null;
    max_salary?: number | null;
    currency?: string;
    type?: string;
    pay_in?: string;
    not_disclosed?: boolean;
  };
  regnRequirements?: {
    end_regn_dt?: string;
    start_regn_dt?: string;
  };
}

function parseUnstopLocations(
  raw: UnstopOpportunityItem['locations'],
  workMode: JobWorkMode
): string[] {
  if (workMode === 'remote') return ['Remote'];
  if (!Array.isArray(raw) || raw.length === 0) return ['India'];
  const mapped = raw
    .map((loc) => (typeof loc === 'string' ? loc : loc.city || loc.location || ''))
    .map((s) => s.trim())
    .filter(Boolean);
  return mapped.length > 0 ? mapped : ['India'];
}

function formatUnstopComp(jobDetail?: UnstopOpportunityItem['jobDetail']): {
  label: string;
  monthly: number;
  annual: number;
} {
  if (!jobDetail || jobDetail.not_disclosed || (!jobDetail.min_salary && !jobDetail.max_salary)) {
    return { label: 'Competitive / Not Disclosed', monthly: 0, annual: 0 };
  }
  const min = jobDetail.min_salary || 0;
  const max = jobDetail.max_salary || min;
  const symbol = jobDetail.currency?.includes('dollar') ? '$' : '₹';
  const range =
    min && max && min !== max
      ? `${symbol}${min.toLocaleString()} - ${symbol}${max.toLocaleString()}`
      : `${symbol}${(max || min).toLocaleString()}`;
  const payIn = (jobDetail.pay_in || 'monthly').toLowerCase();

  if (payIn.includes('year') || payIn.includes('annum') || max > 300000) {
    return { label: `${range}/year`, monthly: Math.round(max / 12), annual: Math.round(max) };
  }
  return { label: `${range}/month`, monthly: Math.round(max), annual: Math.round(max * 12) };
}

export function mapUnstopItemToCandidate(
  item: UnstopOpportunityItem,
  opportunityType: JobOpportunityType,
  userTargetDomains?: string[]
): IngestedJobCandidate | null {
  const statusNorm = (item.status || '').toLowerCase();
  const isOpen = statusNorm === 'live' || statusNorm === 'open' || item.regn_open === 1;
  if (!isOpen) return null;

  const expiresAt = item.regnRequirements?.end_regn_dt || item.end_date;
  if (!expiresAt || !isFutureTimestamp(expiresAt)) return null;

  const title = (item.title || '').trim();
  const companyName = (item.organisation?.name || '').trim();
  if (!title || !companyName) return null;

  // Canonical URL preference: https://unstop.com/<public_url>
  const rawPublic = (item.public_url || '').trim();
  const applyUrl = rawPublic
    ? rawPublic.startsWith('http')
      ? rawPublic
      : `https://unstop.com/${rawPublic.replace(/^\/+/, '')}`
    : (item.seo_url || '').trim();
  if (!applyUrl) return null;

  const rawSkills = (item.required_skills || [])
    .map((s) => s.skill_name || s.skill || '')
    .filter(Boolean);
  const plainDetails = (item.details || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const extractedSkills =
    rawSkills.length > 0 ? rawSkills : extractSkillsFromText(`${title} ${plainDetails}`);

  if (
    !isTechRelevantListing({
      title,
      description: plainDetails,
      skills: extractedSkills,
      userTargetDomains,
    })
  ) {
    return null;
  }

  const rawType = (item.jobDetail?.type || '').toLowerCase();
  let workMode: JobWorkMode = 'onsite';
  if (rawType === 'wfh' || rawType === 'remote' || /\bremote\b/i.test(title)) {
    workMode = 'remote';
  } else if (rawType === 'hybrid' || /\bhybrid\b/i.test(title)) {
    workMode = 'hybrid';
  }

  const comp = formatUnstopComp(item.jobDetail);
  const postedAt = item.approved_date
    ? new Date(item.approved_date).toISOString()
    : item.updated_at
      ? new Date(item.updated_at).toISOString()
      : new Date().toISOString();

  return {
    platform: 'unstop',
    external_id: String(item.id),
    apply_url: applyUrl,
    title,
    company_name: companyName,
    company_logo: item.logoUrl2 || null,
    opportunity_type: opportunityType,
    work_mode: workMode,
    locations: parseUnstopLocations(item.locations, workMode),
    compensation: comp.label,
    compensation_monthly_equiv: comp.monthly,
    compensation_annual_equiv: comp.annual,
    required_skills: extractedSkills.slice(0, 8),
    min_cgpa: null,
    eligible_batches: ['2026', '2027', '2028'],
    description_snippet:
      plainDetails.slice(0, 320) || `${title} opportunity at ${companyName} on Unstop.`,
    posted_at: Number.isNaN(new Date(postedAt).getTime()) ? new Date().toISOString() : postedAt,
    expires_at: new Date(expiresAt).toISOString(),
  };
}

export async function fetchUnstopLiveJobs(userTargetDomains?: string[]): Promise<{
  candidates: IngestedJobCandidate[];
  status: 'success' | 'partial' | 'failed' | 'skipped';
  error?: string;
}> {
  if (!env.ENABLE_LIVE_WEB_ADAPTERS) {
    return { candidates: [], status: 'skipped', error: 'Live web adapters disabled' };
  }

  const rawCandidates: IngestedJobCandidate[] = [];
  const seenIds = new Set<string>();
  let hadError = false;
  let lastError = '';

  const targets: Array<{ url: string; type: JobOpportunityType }> = [
    {
      url: 'https://unstop.com/api/public/opportunity/search-result?opportunity=internships&oppstatus=open&searchTerm=software&per_page=15&page=1',
      type: 'internship',
    },
    {
      url: 'https://unstop.com/api/public/opportunity/search-result?opportunity=internships&oppstatus=open&searchTerm=web-development&per_page=12&page=1',
      type: 'internship',
    },
    {
      url: 'https://unstop.com/api/public/opportunity/search-result?opportunity=internships&oppstatus=open&searchTerm=data&per_page=10&page=1',
      type: 'internship',
    },
    {
      url: 'https://unstop.com/api/public/opportunity/search-result?opportunity=jobs&oppstatus=open&searchTerm=software&per_page=15&page=1',
      type: 'full_time',
    },
    {
      url: 'https://unstop.com/api/public/opportunity/search-result?opportunity=jobs&oppstatus=open&searchTerm=full-stack&per_page=10&page=1',
      type: 'full_time',
    },
  ];

  for (const target of targets) {
    try {
      const res = await fetch(target.url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) {
        hadError = true;
        lastError = `Unstop HTTP ${res.status}`;
        continue;
      }
      const json = (await res.json()) as { data?: { data?: UnstopOpportunityItem[] } };
      for (const item of json.data?.data || []) {
        const key = String(item.id);
        if (seenIds.has(key)) continue;
        const mapped = mapUnstopItemToCandidate(item, target.type, userTargetDomains);
        if (mapped) {
          if (!mapped.expires_at) mapped.expires_at = addDaysIso(mapped.posted_at, 14);
          seenIds.add(key);
          rawCandidates.push(mapped);
        }
      }
    } catch (err) {
      hadError = true;
      lastError = err instanceof Error ? err.message : 'Unstop network error';
    }
  }

  // Strictly verify live reachability of each candidate apply URL
  const verifiedResults = await runWithConcurrency<IngestedJobCandidate, IngestedJobCandidate | null>(
    rawCandidates.slice(0, 20),
    5,
    async (cand) => {
      const check = await verifyAndNormalizeApplyUrl(cand.apply_url, 'unstop');
      if (!check) return null;
      return {
        ...cand,
        apply_url: check.verifiedUrl,
        verified_apply_url: check.verifiedUrl,
        link_verified_at: check.verifiedAt,
      };
    }
  );

  const verifiedCandidates = verifiedResults.filter((x): x is IngestedJobCandidate => x !== null);

  return {
    candidates: verifiedCandidates,
    status: hadError ? (verifiedCandidates.length > 0 ? 'partial' : 'failed') : 'success',
    error: lastError || undefined,
  };
}
