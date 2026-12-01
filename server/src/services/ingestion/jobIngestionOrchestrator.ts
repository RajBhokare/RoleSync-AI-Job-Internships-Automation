import { env } from '../../config/env.js';
import { db } from '../../db/client.js';
import { runExpirationSweep } from './expirationSweeper.js';
import { fetchGlobalJobsLive } from './globalJobsAdapter.js';
import { fetchInternshalaLiveJobs } from './internshalaAdapter.js';
import type { IngestedJobCandidate } from './types.js';
import { fetchUnstopLiveJobs } from './unstopAdapter.js';
import { upsertJobListing } from './upsertJobListing.js';
import { verifyAndNormalizeApplyUrl } from './urlVerifier.js';

export interface SyncRunSummary {
  totalFetched: number;
  newInserted: number;
  mergedSources: number;
  skippedExpired: number;
  skippedUnverified: number;
  expiredDeactivated: number;
  platforms: Array<{
    platform: string;
    fetched: number;
    inserted: number;
    status: string;
    error?: string;
  }>;
  insertedJobIds: string[];
  ranAt: string;
}

export class JobIngestionOrchestrator {
  async purgeSyntheticOrBrokenListings(): Promise<number> {
    const { rows } = await db.query<{ id: string }>(
      `DELETE FROM public.job_listings
       WHERE is_mock = TRUE
          OR verified_apply_url IS NULL
          OR verified_apply_url NOT LIKE 'https://%'
          OR verified_apply_url LIKE '%mock%'
          OR verified_apply_url LIKE '%example.com%'
       RETURNING id`
    );
    return rows.length;
  }

  async ensureInitialListings(): Promise<void> {
    await this.purgeSyntheticOrBrokenListings();
    await runExpirationSweep(false);

    const { rows } = await db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM public.job_listings
       WHERE is_active = TRUE
         AND is_mock = FALSE
         AND expires_at > NOW()
         AND verified_apply_url IS NOT NULL
         AND verified_apply_url LIKE 'https://%'`
    );
    const activeCount = parseInt(rows[0]?.count || '0', 10);
    if (activeCount > 0) return;

    if (env.ENABLE_LIVE_WEB_ADAPTERS && env.NODE_ENV !== 'test') {
      await this.runFullSync({ includeLiveAdapters: true });
    }
  }

  async ingestCandidates(
    platformLabel: string,
    candidates: IngestedJobCandidate[],
    status: 'success' | 'partial' | 'failed' | 'skipped' = 'success',
    errorMessage?: string,
    verifyUrlsIfMissing = true
  ): Promise<{
    fetched: number;
    inserted: number;
    merged: number;
    skippedExpired: number;
    skippedUnverified: number;
    insertedIds: string[];
  }> {
    let inserted = 0;
    let merged = 0;
    let skippedExpired = 0;
    let skippedUnverified = 0;
    const insertedIds: string[] = [];

    for (const raw of candidates) {
      let cand = raw;
      if (!cand.verified_apply_url && verifyUrlsIfMissing) {
        const checked = await verifyAndNormalizeApplyUrl(cand.apply_url, cand.platform);
        if (!checked) {
          skippedUnverified += 1;
          continue;
        }
        cand = {
          ...cand,
          apply_url: checked.verifiedUrl,
          verified_apply_url: checked.verifiedUrl,
          link_verified_at: checked.verifiedAt,
        };
      }

      const res = await upsertJobListing(cand);
      if (res.skippedExpired) {
        skippedExpired += 1;
      } else if (res.skippedUnverified) {
        skippedUnverified += 1;
      } else if (res.inserted && res.job) {
        inserted += 1;
        insertedIds.push(res.job.id);
      } else if (res.mergedSource) {
        merged += 1;
      }
    }

    await db.query(
      `INSERT INTO public.sync_runs (platform, fetched_count, new_inserted, dead_links_rejected, expired_deactivated, status, error_message)
       VALUES ($1, $2, $3, $4, 0, $5, $6)`,
      [platformLabel, candidates.length, inserted, skippedUnverified, status, errorMessage ?? null]
    );

    return {
      fetched: candidates.length,
      inserted,
      merged,
      skippedExpired,
      skippedUnverified,
      insertedIds,
    };
  }

  async runFullSync(options?: {
    includeLiveAdapters?: boolean;
    userTargetDomains?: string[];
  }): Promise<SyncRunSummary> {
    await this.purgeSyntheticOrBrokenListings();
    const expiredDeactivated = await runExpirationSweep(false);
    const includeLive = options?.includeLiveAdapters ?? true;

    const platformSummaries: SyncRunSummary['platforms'] = [];
    const insertedJobIds: string[] = [];
    let totalFetched = 0;
    let newInserted = 0;
    let mergedSources = 0;
    let skippedExpired = 0;
    let skippedUnverified = 0;

    if (!includeLive) {
      return {
        totalFetched: 0,
        newInserted: 0,
        mergedSources: 0,
        skippedExpired: 0,
        skippedUnverified: 0,
        expiredDeactivated,
        platforms: [],
        insertedJobIds: [],
        ranAt: new Date().toISOString(),
      };
    }

    // Run Global Jobs (JSearch OR Remotive/Arbeitnow/Himalayas), Unstop, and Internshala in parallel
    const [globalRes, unstopRes, internshalaRes] = await Promise.all([
      fetchGlobalJobsLive(options?.userTargetDomains),
      fetchUnstopLiveJobs(options?.userTargetDomains),
      fetchInternshalaLiveJobs(options?.userTargetDomains),
    ]);

    const gSummary = await this.ingestCandidates(
      globalRes.sourceLabel,
      globalRes.candidates,
      globalRes.status,
      globalRes.error,
      false
    );
    totalFetched += gSummary.fetched;
    newInserted += gSummary.inserted;
    mergedSources += gSummary.merged;
    skippedExpired += gSummary.skippedExpired;
    skippedUnverified += gSummary.skippedUnverified;
    insertedJobIds.push(...gSummary.insertedIds);
    platformSummaries.push({
      platform: env.JSEARCH_API_KEY
        ? 'LinkedIn / Indeed / Glassdoor (JSearch)'
        : 'Global Remote (Remotive / Arbeitnow / Himalayas)',
      fetched: gSummary.fetched,
      inserted: gSummary.inserted,
      status: globalRes.status,
      error: globalRes.error,
    });

    const uSummary = await this.ingestCandidates(
      'unstop',
      unstopRes.candidates,
      unstopRes.status,
      unstopRes.error,
      false
    );
    totalFetched += uSummary.fetched;
    newInserted += uSummary.inserted;
    mergedSources += uSummary.merged;
    skippedExpired += uSummary.skippedExpired;
    skippedUnverified += uSummary.skippedUnverified;
    insertedJobIds.push(...uSummary.insertedIds);
    platformSummaries.push({
      platform: 'Unstop',
      fetched: uSummary.fetched,
      inserted: uSummary.inserted,
      status: unstopRes.status,
      error: unstopRes.error,
    });

    const iSummary = await this.ingestCandidates(
      'internshala',
      internshalaRes.candidates,
      internshalaRes.status,
      internshalaRes.error,
      false
    );
    totalFetched += iSummary.fetched;
    newInserted += iSummary.inserted;
    mergedSources += iSummary.merged;
    skippedExpired += iSummary.skippedExpired;
    skippedUnverified += iSummary.skippedUnverified;
    insertedJobIds.push(...iSummary.insertedIds);
    platformSummaries.push({
      platform: 'Internshala',
      fetched: iSummary.fetched,
      inserted: iSummary.inserted,
      status: internshalaRes.status,
      error: internshalaRes.error,
    });

    await db.query(
      `INSERT INTO public.sync_runs (platform, fetched_count, new_inserted, dead_links_rejected, expired_deactivated, status)
       VALUES ('orchestrator_full_sync', $1, $2, $3, $4, 'success')`,
      [totalFetched, newInserted, skippedUnverified, expiredDeactivated]
    );

    return {
      totalFetched,
      newInserted,
      mergedSources,
      skippedExpired,
      skippedUnverified,
      expiredDeactivated,
      platforms: platformSummaries,
      insertedJobIds,
      ranAt: new Date().toISOString(),
    };
  }
}

export const jobIngestionOrchestrator = new JobIngestionOrchestrator();
