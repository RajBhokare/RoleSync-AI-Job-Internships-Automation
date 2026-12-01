import { env } from '../../config/env.js';
import type { JobOpportunityType, JobWorkMode, PlatformSlug } from '../../types/domain.js';
import { isTechRelevantListing } from './domainFilter.js';
import {
  addDaysIso,
  extractSkillsFromText,
  isFutureTimestamp,
  runWithConcurrency,
  type IngestedJobCandidate,
} from './types.js';
import { verifyAndNormalizeApplyUrl } from './urlVerifier.js';

interface JSearchJobItem {
  job_id: string;
  employer_name?: string;
  employer_logo?: string | null;
  job_publisher?: string;
  job_title?: string;
  job_employment_type?: string;
  job_apply_link?: string;
  apply_options?: Array<{ publisher?: string; apply_link?: string }>;
  job_description?: string;
  job_is_remote?: boolean;
  job_city?: string;
  job_state?: string;
  job_country?: string;
  job_posted_at_datetime_utc?: string;
  job_offer_expiration_datetime_utc?: string | null;
  job_required_skills?: string[] | null;
  job_min_salary?: number | null;
  job_max_salary?: number | null;
  job_salary_currency?: string | null;
  job_salary_period?: string | null;
}

interface RemotiveJobItem {
  id: number;
  url: string;
  title: string;
  company_name: string;
  company_logo?: string;
  category?: string;
  tags?: string[];
  job_type?: string;
  publication_date: string;
  candidate_required_location?: string;
  salary?: string;
  description?: string;
}

interface ArbeitnowJobItem {
  slug: string;
  company_name: string;
  title: string;
  description?: string;
  remote: boolean;
  url: string;
  tags?: string[];
  job_types?: string[];
  location?: string;
  created_at: number;
}

interface HimalayasJobItem {
  guid?: string;
  applicationLink?: string;
  title: string;
  excerpt?: string;
  description?: string;
  companyName: string;
  companyLogo?: string;
  employmentType?: string;
  minSalary?: number | null;
  maxSalary?: number | null;
  currency?: string | null;
  salaryPeriod?: string | null;
  locationRestrictions?: string[];
  parentCategories?: string[];
  categories?: string[];
  pubDate?: number;
  expiryDate?: number;
}

export function mapJSearchPublisher(publisher?: string): PlatformSlug | null {
  if (!publisher) return null;
  const lower = publisher.toLowerCase();
  if (lower.includes('linkedin')) return 'linkedin';
  if (lower.includes('indeed')) return 'indeed';
  if (lower.includes('glassdoor')) return 'glassdoor';
  return null;
}

function formatJSearchCompensation(item: JSearchJobItem): {
  label: string;
  monthly: number;
  annual: number;
} {
  const min = item.job_min_salary;
  const max = item.job_max_salary;
  if (!min && !max) {
    return { label: 'Competitive / Not Disclosed', monthly: 0, annual: 0 };
  }
  const currency = item.job_salary_currency === 'INR' ? '₹' : '$';
  const period = (item.job_salary_period || 'YEAR').toLowerCase();
  const val = max || min || 0;
  const rangeStr =
    min && max && min !== max
      ? `${currency}${min.toLocaleString()} - ${currency}${max.toLocaleString()}`
      : `${currency}${val.toLocaleString()}`;

  if (period.includes('month')) {
    return { label: `${rangeStr}/month`, monthly: Math.round(val), annual: Math.round(val * 12) };
  }
  return { label: `${rangeStr}/${period}`, monthly: Math.round(val / 12), annual: Math.round(val) };
}

export function mapJSearchItemToCandidates(
  item: JSearchJobItem,
  userTargetDomains?: string[]
): IngestedJobCandidate[] {
  if (!item.job_title || !item.employer_name || !item.job_apply_link) return [];

  const postedAt = item.job_posted_at_datetime_utc || new Date().toISOString();
  const expiresAt = item.job_offer_expiration_datetime_utc || addDaysIso(postedAt, 14);
  if (!isFutureTimestamp(expiresAt)) return [];

  const desc = item.job_description || '';
  const skills =
    item.job_required_skills && item.job_required_skills.length > 0
      ? item.job_required_skills
      : extractSkillsFromText(`${item.job_title}\n${desc}`);

  if (
    !isTechRelevantListing({
      title: item.job_title,
      description: desc,
      skills,
      userTargetDomains,
    })
  ) {
    return [];
  }

  const matchedPlatforms = new Map<PlatformSlug, string>();
  const primaryMapped = mapJSearchPublisher(item.job_publisher);
  if (primaryMapped) {
    matchedPlatforms.set(primaryMapped, item.job_apply_link);
  }
  for (const opt of item.apply_options || []) {
    const mapped = mapJSearchPublisher(opt.publisher);
    if (mapped && opt.apply_link && !matchedPlatforms.has(mapped)) {
      matchedPlatforms.set(mapped, opt.apply_link);
    }
  }
  if (matchedPlatforms.size === 0) return [];

  const isIntern =
    /\bintern(ship)?\b/i.test(item.job_title) ||
    item.job_employment_type?.toUpperCase() === 'INTERN';
  const opportunityType: JobOpportunityType = isIntern ? 'internship' : 'full_time';

  let workMode: JobWorkMode = 'onsite';
  if (item.job_is_remote || /\bremote\b/i.test(item.job_title)) {
    workMode = 'remote';
  } else if (/\bhybrid\b/i.test(`${item.job_title} ${desc.slice(0, 500)}`)) {
    workMode = 'hybrid';
  }

  const locations =
    workMode === 'remote'
      ? ['Remote']
      : [item.job_city, item.job_state, item.job_country].filter((v): v is string => Boolean(v));

  const comp = formatJSearchCompensation(item);

  return Array.from(matchedPlatforms.entries()).map(([platform, applyUrl]) => ({
    platform,
    external_id: `${item.job_id}-${platform}`,
    apply_url: applyUrl,
    title: item.job_title!,
    company_name: item.employer_name!,
    company_logo: item.employer_logo ?? null,
    opportunity_type: opportunityType,
    work_mode: workMode,
    locations: locations.length ? locations : ['India'],
    compensation: comp.label,
    compensation_monthly_equiv: comp.monthly,
    compensation_annual_equiv: comp.annual,
    required_skills: skills.slice(0, 8),
    min_cgpa: null,
    eligible_batches: ['2025', '2026', '2027', '2028'],
    description_snippet: desc.replace(/\s+/g, ' ').trim().slice(0, 320),
    posted_at: postedAt,
    expires_at: expiresAt,
  }));
}

async function fetchRemotiveCandidates(userTargetDomains?: string[]): Promise<IngestedJobCandidate[]> {
  try {
    const res = await fetch('https://remotive.com/api/remote-jobs?category=software-dev&limit=25', {
      headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { jobs?: RemotiveJobItem[] };
    const out: IngestedJobCandidate[] = [];

    for (const item of data.jobs || []) {
      const plainDesc = (item.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const extracted = extractSkillsFromText(`${item.title} ${(item.tags || []).join(' ')} ${plainDesc}`);
      const skills = extracted.length > 0 ? extracted : (item.tags || []).slice(0, 6);

      if (
        !isTechRelevantListing({
          title: item.title,
          description: plainDesc,
          skills,
          categories: item.category ? [item.category] : [],
          userTargetDomains,
        })
      ) {
        continue;
      }

      const postedAt = new Date(item.publication_date || Date.now()).toISOString();
      const expiresAt = addDaysIso(postedAt, 21);
      if (!isFutureTimestamp(expiresAt)) continue;

      const isIntern =
        /\bintern(ship)?\b/i.test(item.title) || (item.job_type || '').toLowerCase().includes('intern');

      out.push({
        platform: 'remotive',
        external_id: `remotive-${item.id}`,
        apply_url: item.url,
        title: item.title.trim(),
        company_name: item.company_name.trim(),
        company_logo: item.company_logo || null,
        opportunity_type: isIntern ? 'internship' : 'full_time',
        work_mode: 'remote',
        locations: item.candidate_required_location
          ? [item.candidate_required_location]
          : ['Remote'],
        compensation: item.salary?.trim() || 'Competitive / Global Remote',
        required_skills: skills.slice(0, 8),
        min_cgpa: null,
        eligible_batches: ['2025', '2026', '2027', '2028'],
        description_snippet: plainDesc.slice(0, 320),
        posted_at: postedAt,
        expires_at: expiresAt,
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchArbeitnowCandidates(userTargetDomains?: string[]): Promise<IngestedJobCandidate[]> {
  try {
    const res = await fetch('https://www.arbeitnow.com/api/job-board-api', {
      headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { data?: ArbeitnowJobItem[] };
    const out: IngestedJobCandidate[] = [];

    for (const item of (json.data || []).slice(0, 80)) {
      const plainDesc = (item.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const extracted = extractSkillsFromText(`${item.title} ${(item.tags || []).join(' ')} ${plainDesc}`);
      const skills = extracted.length > 0 ? extracted : (item.tags || []).slice(0, 6);

      if (
        !isTechRelevantListing({
          title: item.title,
          description: plainDesc,
          skills,
          categories: item.tags || [],
          userTargetDomains,
        })
      ) {
        continue;
      }

      const postedAt = item.created_at
        ? new Date(item.created_at * 1000).toISOString()
        : new Date().toISOString();
      const expiresAt = addDaysIso(postedAt, 21);
      if (!isFutureTimestamp(expiresAt)) continue;

      const typesLower = (item.job_types || []).join(' ').toLowerCase();
      const isIntern =
        /\b(intern|werkstudent|working student)\b/i.test(`${item.title} ${typesLower}`);

      const workMode: JobWorkMode = item.remote
        ? 'remote'
        : /\bhybrid\b/i.test(`${item.title} ${plainDesc.slice(0, 400)}`)
          ? 'hybrid'
          : 'onsite';

      out.push({
        platform: 'arbeitnow',
        external_id: `arbeitnow-${item.slug}`,
        apply_url: item.url,
        title: item.title.trim(),
        company_name: item.company_name.trim(),
        company_logo: null,
        opportunity_type: isIntern ? 'internship' : 'full_time',
        work_mode: workMode,
        locations: item.location ? [item.location] : workMode === 'remote' ? ['Remote'] : ['Europe'],
        compensation: 'Competitive / Disclosed on Portal',
        required_skills: skills.slice(0, 8),
        min_cgpa: null,
        eligible_batches: ['2025', '2026', '2027', '2028'],
        description_snippet: plainDesc.slice(0, 320),
        posted_at: postedAt,
        expires_at: expiresAt,
      });
      if (out.length >= 15) break;
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchHimalayasCandidates(userTargetDomains?: string[]): Promise<IngestedJobCandidate[]> {
  try {
    const res = await fetch('https://himalayas.app/jobs/api?limit=25', {
      headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { jobs?: HimalayasJobItem[] };
    const out: IngestedJobCandidate[] = [];

    for (const item of json.jobs || []) {
      const rawUrl = item.guid || item.applicationLink || '';
      if (!rawUrl) continue;

      const plainDesc = (item.excerpt || item.description || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const skills = extractSkillsFromText(`${item.title} ${plainDesc}`);

      if (
        !isTechRelevantListing({
          title: item.title,
          description: plainDesc,
          skills,
          categories: [...(item.parentCategories || []), ...(item.categories || [])],
          userTargetDomains,
        })
      ) {
        continue;
      }

      const postedAt = item.pubDate
        ? new Date(item.pubDate * 1000).toISOString()
        : new Date().toISOString();
      const expiresAt = item.expiryDate
        ? new Date(item.expiryDate * 1000).toISOString()
        : addDaysIso(postedAt, 21);
      if (!isFutureTimestamp(expiresAt)) continue;

      const isIntern = /\bintern(ship)?\b/i.test(`${item.title} ${item.employmentType || ''}`);
      const salaryStr =
        item.minSalary || item.maxSalary
          ? `${item.currency || '$'}${(item.maxSalary || item.minSalary || 0).toLocaleString()}/${item.salaryPeriod || 'year'}`
          : 'Competitive / Remote';

      out.push({
        platform: 'himalayas',
        external_id: `himalayas-${rawUrl}`,
        apply_url: rawUrl,
        title: item.title.trim(),
        company_name: item.companyName.trim(),
        company_logo: item.companyLogo || null,
        opportunity_type: isIntern ? 'internship' : 'full_time',
        work_mode: 'remote',
        locations:
          item.locationRestrictions && item.locationRestrictions.length > 0
            ? item.locationRestrictions
            : ['Remote'],
        compensation: salaryStr,
        required_skills: skills.slice(0, 8),
        min_cgpa: null,
        eligible_batches: ['2025', '2026', '2027', '2028'],
        description_snippet: plainDesc.slice(0, 320),
        posted_at: postedAt,
        expires_at: expiresAt,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function fetchGlobalJobsLive(userTargetDomains?: string[]): Promise<{
  candidates: IngestedJobCandidate[];
  sourceLabel: string;
  status: 'success' | 'partial' | 'failed' | 'skipped';
  error?: string;
}> {
  if (env.JSEARCH_API_KEY) {
    const rawCandidates: IngestedJobCandidate[] = [];
    let hadError = false;
    let lastErr = '';

    for (const query of env.JSEARCH_QUERIES.slice(0, 3)) {
      try {
        const url = `https://jsearch.p.rapidapi.com/search?query=${encodeURIComponent(
          query
        )}&page=1&num_pages=1&date_posted=3days`;
        const res = await fetch(url, {
          headers: {
            'x-rapidapi-key': env.JSEARCH_API_KEY,
            'x-rapidapi-host': 'jsearch.p.rapidapi.com',
          },
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) {
          hadError = true;
          lastErr = `JSearch HTTP ${res.status}`;
          continue;
        }
        const json = (await res.json()) as { data?: JSearchJobItem[] };
        for (const item of json.data || []) {
          rawCandidates.push(...mapJSearchItemToCandidates(item, userTargetDomains));
        }
      } catch (err) {
        hadError = true;
        lastErr = err instanceof Error ? err.message : 'JSearch fetch error';
      }
    }

    const verified = (
      await runWithConcurrency<IngestedJobCandidate, IngestedJobCandidate | null>(
        rawCandidates.slice(0, 25),
        5,
        async (cand) => {
          const check = await verifyAndNormalizeApplyUrl(cand.apply_url, cand.platform);
          if (!check) return null;
          return {
            ...cand,
            apply_url: check.verifiedUrl,
            verified_apply_url: check.verifiedUrl,
            link_verified_at: check.verifiedAt,
          };
        }
      )
    ).filter((x): x is IngestedJobCandidate => x !== null);

    return {
      candidates: verified,
      sourceLabel: 'jsearch_linkedin_indeed_glassdoor',
      status: hadError ? (verified.length > 0 ? 'partial' : 'failed') : 'success',
      error: lastErr || undefined,
    };
  }

  if (!env.ENABLE_LIVE_WEB_ADAPTERS) {
    return {
      candidates: [],
      sourceLabel: 'global_public_apis',
      status: 'skipped',
      error: 'Live web adapters disabled',
    };
  }

  // Free public, no-key-required tech job APIs (Remotive, Arbeitnow, Himalayas)
  const [remotiveRaw, arbeitnowRaw, himalayasRaw] = await Promise.all([
    fetchRemotiveCandidates(userTargetDomains),
    fetchArbeitnowCandidates(userTargetDomains),
    fetchHimalayasCandidates(userTargetDomains),
  ]);

  const combinedRaw = [
    ...remotiveRaw.slice(0, 12),
    ...arbeitnowRaw.slice(0, 12),
    ...himalayasRaw.slice(0, 8),
  ];

  const verifiedResults = await runWithConcurrency<IngestedJobCandidate, IngestedJobCandidate | null>(
    combinedRaw,
    6,
    async (cand) => {
      const check = await verifyAndNormalizeApplyUrl(cand.apply_url, cand.platform);
      if (!check) return null;
      return {
        ...cand,
        apply_url: check.verifiedUrl,
        verified_apply_url: check.verifiedUrl,
        link_verified_at: check.verifiedAt,
      };
    }
  );

  const verified = verifiedResults.filter((x): x is IngestedJobCandidate => x !== null);

  return {
    candidates: verified,
    sourceLabel: 'remotive_arbeitnow_himalayas',
    status: verified.length > 0 ? 'success' : 'partial',
    error: verified.length === 0 ? 'No live reachable public listings verified' : undefined,
  };
}
