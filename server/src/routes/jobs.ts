import type { Request, Response } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { runAutoApplyForAllActiveUsers, runAutoApplyForUser } from '../services/autoApplyService.js';
import { analyzeAtsKeywords } from '../services/atsAnalyzer.js';
import { evaluateEligibility } from '../services/eligibilityEngine.js';
import { jobIngestionOrchestrator } from '../services/ingestion/jobIngestionOrchestrator.js';
import type { Application, JobListing, PlatformSlug, UserProfile } from '../types/domain.js';
import { verifyWebhookSignature } from '../utils/crypto.js';

const router = Router();

const PLATFORM_SLUGS: PlatformSlug[] = [
  'linkedin',
  'unstop',
  'indeed',
  'internshala',
  'glassdoor',
  'remotive',
  'arbeitnow',
  'himalayas',
];

async function handleLiveFeedQuery(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user!.id;
    const platformParam =
      typeof req.query.platform === 'string' ? req.query.platform.trim().toLowerCase() : 'all';
    const typeParam =
      typeof req.query.type === 'string'
        ? req.query.type.trim().toLowerCase()
        : typeof req.query.opportunityType === 'string'
          ? req.query.opportunityType.trim().toLowerCase()
          : 'all';
    const workModeParam =
      typeof req.query.workMode === 'string' ? req.query.workMode.trim().toLowerCase() : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const hideIneligible = req.query.hideIneligible === 'true';
    const focusTop10 = req.query.focusTop10 === 'true';
    const watchlistOnly = req.query.watchlistOnly === 'true';
    const sort =
      req.query.sort === 'expiring_soon' || req.query.sort === 'match' || req.query.sort === 'priority'
        ? (req.query.sort as 'expiring_soon' | 'match' | 'priority')
        : focusTop10
          ? 'priority'
          : 'newest';
    const page = focusTop10 ? 1 : Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = focusTop10
      ? 10
      : Math.min(100, Math.max(1, parseInt(String(req.query.limit || '50'), 10) || 50));

    const [profileRes, jobsRes, appsRes, syncRunRes] = await Promise.all([
      db.query<UserProfile>(`SELECT * FROM public.user_profiles WHERE user_id = $1`, [userId]),
      // Strictly enforce active, non-mock, non-expired, HTTPS-verified listings at DB level
      db.query<JobListing>(
        `SELECT * FROM public.job_listings
         WHERE is_active = TRUE
           AND is_mock = FALSE
           AND expires_at > NOW()
           AND verified_apply_url IS NOT NULL
           AND verified_apply_url LIKE 'https://%'
         ORDER BY posted_at DESC`
      ),
      db.query<Application>(`SELECT * FROM public.applications WHERE user_id = $1`, [userId]),
      db.query<{ ran_at: string }>(
        `SELECT ran_at FROM public.sync_runs ORDER BY ran_at DESC LIMIT 1`
      ),
    ]);

    const profile = profileRes.rows[0];
    const appByJobId = new Map<string, Application>();
    for (const app of appsRes.rows) {
      appByJobId.set(app.job_id, app);
    }

    const platformCounts: Record<PlatformSlug | 'all', number> = {
      all: jobsRes.rows.length,
      linkedin: 0,
      unstop: 0,
      indeed: 0,
      internshala: 0,
      glassdoor: 0,
      remotive: 0,
      arbeitnow: 0,
      himalayas: 0,
    };

    for (const job of jobsRes.rows) {
      const sourcePlatforms = new Set<PlatformSlug>(
        (job.sources || []).map((s) => s.platform)
      );
      if (sourcePlatforms.size === 0) sourcePlatforms.add(job.primary_platform);
      for (const p of sourcePlatforms) {
        if (p in platformCounts) platformCounts[p] += 1;
      }
    }

    let enriched = jobsRes.rows.map((job) => {
      const eligibility = profile
        ? evaluateEligibility(job, profile)
        : evaluateEligibility(job, {
            id: '',
            user_id: userId,
            phone: '',
            degree: 'B.Tech',
            branch: 'CSE',
            current_year: '3rd Year',
            graduation_year: 2027,
            cgpa: 8.0,
            percentage: 80,
            has_active_backlogs: false,
            skills: [],
            projects: [],
            experience: [],
            education_history: [],
            github_url: '',
            linkedin_url: '',
            portfolio_url: '',
            resume_filename: null,
            resume_storage_path: null,
            resume_mime_type: null,
            resume_text: null,
            resume_parsed_json: {},
            resume_version: 1,
            resume_updated_at: null,
            opportunity_type: 'Both',
            work_modes: ['Remote', 'Hybrid'],
            target_roles: [],
            preferred_cities: [],
            min_stipend_monthly: 0,
            min_ctc_annual: 0,
            automation_mode: 'queue_approval',
            auto_apply_threshold: 85,
            auto_apply_paused: false,
            created_at: '',
            updated_at: '',
          });

      const app = appByJobId.get(job.id);
      const atsAnalysis = profile
        ? analyzeAtsKeywords(job, profile)
        : analyzeAtsKeywords(job, {
            skills: [],
            resume_text: null,
            projects: [],
            experience: [],
          });
      return {
        ...job,
        eligibility,
        atsAnalysis,
        applicationStatus: app?.status || null,
        applicationId: app?.id || null,
        applyMethod: app?.apply_method || null,
      };
    });

    if (platformParam !== 'all' && platformParam !== '') {
      const allowed = platformParam.split(',').map((p) => p.trim().toLowerCase());
      enriched = enriched.filter((j) => {
        const jobPlatforms = (j.sources || []).map((s) => s.platform.toLowerCase());
        if (jobPlatforms.length === 0) jobPlatforms.push(j.primary_platform.toLowerCase());
        return jobPlatforms.some((p) => allowed.includes(p));
      });
    }

    if (typeParam !== 'all' && typeParam !== '') {
      const normalizedType = typeParam.replace('-', '_');
      enriched = enriched.filter((j) => j.opportunity_type === normalizedType);
    }

    if (workModeParam !== 'all' && workModeParam !== '') {
      const allowedModes = workModeParam
        .split(',')
        .map((m) => m.trim().toLowerCase().replace('-', ''));
      enriched = enriched.filter((j) => allowedModes.includes(j.work_mode.toLowerCase()));
    }

    if (search) {
      enriched = enriched.filter(
        (j) =>
          j.company_name.toLowerCase().includes(search) ||
          j.title.toLowerCase().includes(search) ||
          (j.locations || []).some((l) => l.toLowerCase().includes(search)) ||
          (j.required_skills || []).some((s) => s.toLowerCase().includes(search)) ||
          j.description_snippet.toLowerCase().includes(search)
      );
    }

    if (hideIneligible || focusTop10) {
      enriched = enriched.filter((j) => j.eligibility.isEligible);
    }

    if (watchlistOnly) {
      enriched = enriched.filter((j) => Boolean(j.eligibility.watchlistBoosted));
    }

    if (sort === 'expiring_soon') {
      enriched.sort(
        (a, b) => new Date(a.expires_at).getTime() - new Date(b.expires_at).getTime()
      );
    } else if (sort === 'priority') {
      enriched.sort(
        (a, b) =>
          (b.eligibility.compositePriorityScore ?? b.eligibility.matchScore) -
          (a.eligibility.compositePriorityScore ?? a.eligibility.matchScore)
      );
    } else if (sort === 'match') {
      enriched.sort((a, b) => b.eligibility.matchScore - a.eligibility.matchScore);
    } else {
      enriched.sort(
        (a, b) => new Date(b.posted_at).getTime() - new Date(a.posted_at).getTime()
      );
    }

    const totalCount = focusTop10 ? Math.min(10, enriched.length) : enriched.length;
    const offset = (page - 1) * limit;
    const paginatedJobs = enriched.slice(offset, offset + limit);

    res.json({
      jobs: paginatedJobs,
      totalCount,
      platformCounts,
      lastSyncedAt: syncRunRes.rows[0]?.ran_at || new Date().toISOString(),
      page,
      limit,
    });
  } catch (err) {
    console.error('Get live jobs error:', err);
    res.status(500).json({ error: 'Failed to load live opportunities feed' });
  }
}

router.get('/live', requireAuth, handleLiveFeedQuery);
router.get('/', requireAuth, handleLiveFeedQuery);

router.post('/sync', requireAuth, async (req, res) => {
  try {
    const profileRes = await db.query<UserProfile>(
      `SELECT target_roles, skills FROM public.user_profiles WHERE user_id = $1`,
      [req.user!.id]
    );
    const profile = profileRes.rows[0];
    const userTargetDomains = [
      ...(profile?.target_roles || []),
      ...(profile?.skills || []),
    ];

    const syncSummary = await jobIngestionOrchestrator.runFullSync({
      includeLiveAdapters: true,
      userTargetDomains,
    });
    let automation = { autoAppliedCount: 0, queuedCount: 0, skippedDuplicates: 0 };
    if (syncSummary.insertedJobIds.length > 0) {
      automation = await runAutoApplyForUser(req.user!.id, syncSummary.insertedJobIds);
    }
    res.json({
      syncSummary,
      automation,
    });
  } catch (err) {
    console.error('On-demand sync error:', err);
    res.status(500).json({ error: 'Failed to synchronize platform feeds' });
  }
});

router.post('/poll', requireAuth, async (req, res) => {
  try {
    const syncSummary = await jobIngestionOrchestrator.runFullSync({ includeLiveAdapters: true });
    let automation = { autoAppliedCount: 0, queuedCount: 0, skippedDuplicates: 0 };
    if (syncSummary.insertedJobIds.length > 0) {
      automation = await runAutoApplyForUser(req.user!.id, syncSummary.insertedJobIds);
    }
    res.json({
      ingestedCount: syncSummary.newInserted,
      syncSummary,
      automation,
    });
  } catch (err) {
    console.error('Poll jobs error:', err);
    res.status(500).json({ error: 'Failed to poll platform feeds' });
  }
});

router.post('/:id/mark-expired', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { rows } = await db.query<{ id: string; title: string; company_name: string }>(
      `UPDATE public.job_listings
       SET is_active = FALSE
       WHERE id = $1
       RETURNING id, title, company_name`,
      [id]
    );
    if (!rows[0]) {
      res.status(404).json({ error: 'Job listing not found' });
      return;
    }

    await db.query(
      `INSERT INTO public.sync_runs (platform, fetched_count, new_inserted, expired_deactivated, status)
       VALUES ('user_dead_link_report', 0, 0, 1, 'success')`
    );

    res.json({
      markedExpired: true,
      jobId: rows[0].id,
      message: `Marked "${rows[0].title}" at ${rows[0].company_name} as expired and removed it from the live feed.`,
    });
  } catch (err) {
    console.error('Mark expired error:', err);
    res.status(500).json({ error: 'Failed to mark listing expired' });
  }
});

const webhookListingSchema = z.object({
  external_id: z.string().min(1).optional(),
  platform_job_id: z.string().min(1).optional(),
  title: z.string().min(2).optional(),
  role_title: z.string().min(2).optional(),
  company_name: z.string().min(1).optional(),
  company: z.string().min(1).optional(),
  company_logo: z.string().nullable().optional(),
  opportunity_type: z.enum(['internship', 'full_time', 'Internship', 'Full-Time']),
  work_mode: z.enum(['remote', 'hybrid', 'onsite', 'Remote', 'Hybrid', 'On-Site']),
  locations: z.array(z.string()).optional(),
  location: z.string().optional(),
  compensation: z.string().optional(),
  stipend_or_ctc_label: z.string().optional(),
  compensation_monthly_equiv: z.number().int().nonnegative().default(0),
  compensation_annual_equiv: z.number().int().nonnegative().default(0),
  min_cgpa: z.number().min(0).max(10).nullable().optional(),
  no_active_backlogs_required: z.boolean().default(true),
  eligible_batches: z.array(z.union([z.string(), z.number()])).default(['2026', '2027']),
  required_skills: z.array(z.string()).default([]),
  description_snippet: z.string().optional(),
  description: z.string().optional(),
  apply_url: z.string().url(),
  expires_at: z.string().optional(),
  skip_http_verify: z.boolean().optional(),
});

router.post('/webhook/:platform', async (req, res) => {
  try {
    const platformParam = req.params.platform.toLowerCase() as PlatformSlug;
    if (!PLATFORM_SLUGS.includes(platformParam)) {
      res.status(400).json({ error: `Unsupported platform: ${req.params.platform}` });
      return;
    }

    const sig =
      req.header('x-rolesync-signature') ||
      req.header('x-applypulse-signature') ||
      req.header('x-webhook-secret');
    if (!verifyWebhookSignature(JSON.stringify(req.body || {}), sig)) {
      res.status(401).json({ error: 'Invalid webhook signature' });
      return;
    }

    const items = Array.isArray(req.body?.listings) ? req.body.listings : [req.body];
    const validated = z.array(webhookListingSchema).safeParse(items);
    if (!validated.success) {
      res.status(400).json({ error: validated.error.issues[0]?.message || 'Invalid listing payload' });
      return;
    }

    const nowIso = new Date().toISOString();
    const defaultExpIso = new Date(Date.now() + 14 * 86_400_000).toISOString();

    const candidates = validated.data.map((item) => {
      const title = item.title || item.role_title || 'Software Engineer';
      const companyName = item.company_name || item.company || 'Company';
      const oppType =
        item.opportunity_type.toLowerCase().replace('-', '_') === 'internship'
          ? ('internship' as const)
          : ('full_time' as const);
      const wmLower = item.work_mode.toLowerCase().replace('-', '');
      const workMode =
        wmLower === 'remote'
          ? ('remote' as const)
          : wmLower === 'hybrid'
            ? ('hybrid' as const)
            : ('onsite' as const);

      return {
        platform: platformParam,
        external_id: item.external_id || item.platform_job_id || `wh-${Date.now()}`,
        apply_url: item.apply_url,
        verified_apply_url: item.skip_http_verify ? item.apply_url : undefined,
        link_verified_at: item.skip_http_verify ? nowIso : undefined,
        title,
        company_name: companyName,
        company_logo: item.company_logo ?? null,
        opportunity_type: oppType,
        work_mode: workMode,
        locations: item.locations || (item.location ? [item.location] : ['Remote']),
        compensation: item.compensation || item.stipend_or_ctc_label || 'Competitive',
        compensation_monthly_equiv: item.compensation_monthly_equiv,
        compensation_annual_equiv: item.compensation_annual_equiv,
        required_skills: item.required_skills,
        min_cgpa: item.min_cgpa ?? null,
        no_active_backlogs_required: item.no_active_backlogs_required,
        eligible_batches: item.eligible_batches.map(String),
        description_snippet: item.description_snippet || item.description || `${title} at ${companyName}`,
        posted_at: nowIso,
        expires_at: item.expires_at || defaultExpIso,
      };
    });

    const summary = await jobIngestionOrchestrator.ingestCandidates(
      `webhook_${platformParam}`,
      candidates,
      'success',
      undefined,
      true
    );

    if (summary.insertedIds.length > 0) {
      await runAutoApplyForAllActiveUsers(summary.insertedIds);
    }

    res.status(201).json({
      ingestedCount: summary.inserted,
      mergedSources: summary.merged,
      skippedExpired: summary.skippedExpired,
      skippedUnverified: summary.skippedUnverified,
      insertedIds: summary.insertedIds,
    });
  } catch (err) {
    console.error('Webhook ingest error:', err);
    res.status(500).json({ error: 'Webhook ingestion failed' });
  }
});

export default router;
