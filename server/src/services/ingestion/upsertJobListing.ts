import crypto from 'node:crypto';
import { db } from '../../db/client.js';
import type { JobListing, JobSource } from '../../types/domain.js';
import { normalizeCompany, normalizeRole } from '../../utils/crypto.js';
import { isFutureTimestamp, pickBrandColor, type IngestedJobCandidate } from './types.js';

export function computeJobDedupeHash(
  companyName: string,
  title: string,
  workMode: string
): string {
  const normCompany = normalizeCompany(companyName) || companyName.trim().toLowerCase();
  const normTitle = normalizeRole(title) || title.trim().toLowerCase();
  const normMode = workMode.trim().toLowerCase();
  const canonical = `${normCompany}|${normTitle}|${normMode}`;
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export interface UpsertResult {
  job: JobListing | null;
  inserted: boolean;
  mergedSource: boolean;
  skippedExpired: boolean;
  skippedUnverified: boolean;
}

export async function upsertJobListing(candidate: IngestedJobCandidate): Promise<UpsertResult> {
  if (!isFutureTimestamp(candidate.expires_at)) {
    return {
      job: null,
      inserted: false,
      mergedSource: false,
      skippedExpired: true,
      skippedUnverified: false,
    };
  }

  const verifiedUrl = (candidate.verified_apply_url || '').trim();
  if (!verifiedUrl || !verifiedUrl.startsWith('https://') || /\bmock\b|example\.com/i.test(verifiedUrl)) {
    return {
      job: null,
      inserted: false,
      mergedSource: false,
      skippedExpired: false,
      skippedUnverified: true,
    };
  }

  const verifiedAt = candidate.link_verified_at || new Date().toISOString();
  const companyNorm = normalizeCompany(candidate.company_name);
  const roleNorm = normalizeRole(candidate.title);
  const dedupeHash = computeJobDedupeHash(
    candidate.company_name,
    candidate.title,
    candidate.work_mode
  );

  const newSource: JobSource = {
    platform: candidate.platform,
    external_id: candidate.external_id,
    apply_url: verifiedUrl,
    posted_at: candidate.posted_at,
  };

  const existingRes = await db.query<JobListing>(
    `SELECT * FROM public.job_listings WHERE dedupe_hash = $1 LIMIT 1`,
    [dedupeHash]
  );

  const existing = existingRes.rows[0];
  if (existing) {
    const currentSources = Array.isArray(existing.sources) ? existing.sources : [];
    const hasPlatform = currentSources.some((s) => s.platform === candidate.platform);
    const updatedSources = hasPlatform ? currentSources : [...currentSources, newSource];

    const mergedSkills = Array.from(
      new Set([...(existing.required_skills || []), ...(candidate.required_skills || [])])
    );
    const mergedLocations = Array.from(
      new Set([...(existing.locations || []), ...(candidate.locations || [])])
    );
    const mergedBatches = Array.from(
      new Set([...(existing.eligible_batches || []), ...(candidate.eligible_batches || [])])
    );

    const existingExpMs = new Date(existing.expires_at).getTime();
    const candidateExpMs = new Date(candidate.expires_at).getTime();
    const extendedExpiresAt =
      candidateExpMs > existingExpMs ? candidate.expires_at : existing.expires_at;

    const { rows } = await db.query<JobListing>(
      `UPDATE public.job_listings SET
        sources = $1::jsonb,
        expires_at = $2,
        is_active = TRUE,
        is_mock = FALSE,
        verified_apply_url = COALESCE(NULLIF(verified_apply_url, ''), $3),
        link_verified_at = COALESCE($4, link_verified_at),
        required_skills = $5::text[],
        locations = $6::text[],
        eligible_batches = $7::text[],
        company_logo = COALESCE(company_logo, $8)
       WHERE id = $9
       RETURNING *`,
      [
        JSON.stringify(updatedSources),
        extendedExpiresAt,
        verifiedUrl,
        verifiedAt,
        mergedSkills,
        mergedLocations,
        mergedBatches,
        candidate.company_logo ?? null,
        existing.id,
      ]
    );

    return {
      job: rows[0],
      inserted: false,
      mergedSource: !hasPlatform,
      skippedExpired: false,
      skippedUnverified: false,
    };
  }

  const domain = companyNorm ? `${companyNorm}.com` : 'company.com';
  const color = candidate.company_logo_color || pickBrandColor(candidate.company_name);

  const { rows } = await db.query<JobListing>(
    `INSERT INTO public.job_listings (
      dedupe_hash, title, company_name, company_logo, company_normalized, role_normalized,
      company_domain, company_logo_color, opportunity_type, work_mode, locations,
      compensation, compensation_monthly_equiv, compensation_annual_equiv,
      required_skills, min_cgpa, no_active_backlogs_required, eligible_batches,
      sources, primary_platform, verified_apply_url, link_verified_at, is_mock,
      description_snippet, posted_at, expires_at, is_active
    ) VALUES (
      $1, $2, $3, $4, $5, $6,
      $7, $8, $9::public.job_opportunity_type, $10::public.job_work_mode, $11::text[],
      $12, $13, $14,
      $15::text[], $16, $17, $18::text[],
      $19::jsonb, $20, $21, $22, FALSE,
      $23, $24, $25, TRUE
    )
    RETURNING *`,
    [
      dedupeHash,
      candidate.title.trim(),
      candidate.company_name.trim(),
      candidate.company_logo ?? null,
      companyNorm,
      roleNorm,
      domain,
      color,
      candidate.opportunity_type,
      candidate.work_mode,
      candidate.locations.length ? candidate.locations : ['Remote'],
      candidate.compensation || 'Competitive / Not Disclosed',
      candidate.compensation_monthly_equiv ?? 0,
      candidate.compensation_annual_equiv ?? 0,
      candidate.required_skills,
      candidate.min_cgpa ?? null,
      candidate.no_active_backlogs_required ?? true,
      candidate.eligible_batches?.length ? candidate.eligible_batches : ['2026', '2027'],
      JSON.stringify([newSource]),
      candidate.platform,
      verifiedUrl,
      verifiedAt,
      candidate.description_snippet.slice(0, 600),
      candidate.posted_at,
      candidate.expires_at,
    ]
  );

  return {
    job: rows[0],
    inserted: true,
    mergedSource: false,
    skippedExpired: false,
    skippedUnverified: false,
  };
}
