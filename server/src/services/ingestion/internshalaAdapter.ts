import * as cheerio from 'cheerio';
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

export function parseInternshalaDeadline(text: string, postedAtIso: string): string {
  const clean = text.trim();
  if (!clean) return addDaysIso(postedAtIso, 14);

  const normalized = clean
    .replace(/apply by[:\s]*/i, '')
    .replace(/'\s*(\d{2})\b/, ' 20$1')
    .trim();
  const parsed = new Date(normalized);
  if (!Number.isNaN(parsed.getTime())) {
    parsed.setHours(23, 59, 59, 0);
    return parsed.toISOString();
  }
  return addDaysIso(postedAtIso, 14);
}

function parsePostedAtLabel(label: string): string {
  const lower = label.toLowerCase();
  const now = Date.now();
  if (lower.includes('just now') || lower.includes('few hours') || lower.includes('today')) {
    return new Date(now - 3 * 3600_000).toISOString();
  }
  const dayMatch = lower.match(/(\d+)\s*day/);
  if (dayMatch) {
    return new Date(now - Number(dayMatch[1]) * 86_400_000).toISOString();
  }
  const weekMatch = lower.match(/(\d+)\s*week/);
  if (weekMatch) {
    return new Date(now - Number(weekMatch[1]) * 7 * 86_400_000).toISOString();
  }
  return new Date(now - 12 * 3600_000).toISOString();
}

function parseCompensationNumbers(
  label: string,
  opportunityType: JobOpportunityType
): { monthly: number; annual: number } {
  const digits = label.replace(/,/g, '').match(/\d+/g);
  if (!digits || digits.length === 0) return { monthly: 0, annual: 0 };
  const val = Number(digits[digits.length - 1]);
  if (opportunityType === 'full_time' || /lpa/i.test(label)) {
    const annual = val < 100 ? val * 100_000 : val;
    return { monthly: Math.round(annual / 12), annual: Math.round(annual) };
  }
  return { monthly: val, annual: val * 12 };
}

export function parseInternshalaHtml(
  html: string,
  opportunityType: JobOpportunityType,
  userTargetDomains?: string[]
): IngestedJobCandidate[] {
  const $ = cheerio.load(html);
  const results: IngestedJobCandidate[] = [];

  $('.individual_internship').each((_idx, el) => {
    const card = $(el);
    const externalId =
      card.attr('internshipid') ||
      card.attr('id')?.replace('individual_internship_', '') ||
      '';
    const titleEl = card.find('.job-title-href').first();
    const title = titleEl.text().trim();
    const href = (
      card.find('a[href*="/internship/detail/"], a[href*="/job/detail/"]').first().attr('href') ||
      titleEl.attr('href') ||
      card.attr('data-href') ||
      ''
    ).trim();
    const companyName = card.find('.company-name').first().text().trim();

    if (!externalId || !title || !companyName || !href) return;

    const applyUrl = href.startsWith('http')
      ? href
      : `https://internshala.com/${href.replace(/^\/+/, '')}`;
    const companyLogo = card.find('.internship_logo img').attr('src') || null;
    const rawLocText = card.find('.locations').text().replace(/\s+/g, ' ').trim();
    const compensation =
      card.find('.stipend').first().text().replace(/\s+/g, ' ').trim() || 'Competitive';
    const snippet = card.find('.about_job .text').text().replace(/\s+/g, ' ').trim();

    const skills: string[] = [];
    card.find('.job_skill').each((_i, sEl) => {
      const sk = $(sEl).text().trim();
      if (sk) skills.push(sk);
    });

    const finalSkills =
      skills.length > 0 ? skills : extractSkillsFromText(`${title} ${snippet}`);

    if (
      !isTechRelevantListing({
        title,
        description: snippet,
        skills: finalSkills,
        userTargetDomains,
      })
    ) {
      return;
    }

    let workMode: JobWorkMode = 'onsite';
    if (/work from home|remote/i.test(rawLocText)) {
      workMode = 'remote';
    } else if (/hybrid/i.test(rawLocText)) {
      workMode = 'hybrid';
    }

    const cleanedLoc = rawLocText
      .replace(/\(hybrid\)/gi, '')
      .replace(/work from home/gi, 'Remote')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const postedLabel = card.find('.status-success span, .status-info span').first().text().trim();
    const postedAt = parsePostedAtLabel(postedLabel);

    const applyByText = card
      .find('.apply_by, .other_detail_item:contains("Apply by")')
      .text()
      .trim();
    const expiresAt = parseInternshalaDeadline(applyByText, postedAt);
    if (!isFutureTimestamp(expiresAt)) return;

    const compNums = parseCompensationNumbers(compensation, opportunityType);

    results.push({
      platform: 'internshala',
      external_id: externalId,
      apply_url: applyUrl,
      title,
      company_name: companyName,
      company_logo: companyLogo,
      opportunity_type: opportunityType,
      work_mode: workMode,
      locations: cleanedLoc.length > 0 ? cleanedLoc : ['Remote'],
      compensation,
      compensation_monthly_equiv: compNums.monthly,
      compensation_annual_equiv: compNums.annual,
      required_skills: finalSkills.slice(0, 8),
      min_cgpa: null,
      eligible_batches: ['2026', '2027', '2028'],
      description_snippet: snippet.slice(0, 320) || `${title} at ${companyName} via Internshala.`,
      posted_at: postedAt,
      expires_at: expiresAt,
    });
  });

  return results;
}

export async function fetchInternshalaLiveJobs(userTargetDomains?: string[]): Promise<{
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

  const pages: Array<{ url: string; type: JobOpportunityType }> = [
    {
      url: 'https://internshala.com/internships/web-development,software-development,python,react,node-js-internship/',
      type: 'internship',
    },
    {
      url: 'https://internshala.com/jobs/software-development-jobs/',
      type: 'full_time',
    },
  ];

  for (const page of pages) {
    try {
      const res = await fetch(page.url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Accept: 'text/html',
        },
        signal: AbortSignal.timeout(9_000),
      });
      if (!res.ok) {
        hadError = true;
        lastError = `Internshala HTTP ${res.status}`;
        continue;
      }
      const html = await res.text();
      const parsed = parseInternshalaHtml(html, page.type, userTargetDomains);
      for (const item of parsed.slice(0, 12)) {
        if (!seenIds.has(item.external_id)) {
          seenIds.add(item.external_id);
          rawCandidates.push(item);
        }
      }
    } catch (err) {
      hadError = true;
      lastError = err instanceof Error ? err.message : 'Internshala fetch failed';
    }
  }

  const verifiedResults = await runWithConcurrency<IngestedJobCandidate, IngestedJobCandidate | null>(
    rawCandidates.slice(0, 20),
    5,
    async (cand) => {
      const check = await verifyAndNormalizeApplyUrl(cand.apply_url, 'internshala');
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
