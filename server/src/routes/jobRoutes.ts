import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { runAutoApplyForAllActiveUsers, runAutoApplyForUser } from '../services/autoApplyService.js';
import { evaluateEligibility } from '../services/eligibilityEngine.js';
import { jobIngestionService } from '../services/jobIngestionService.js';
import type { Application, JobListing, UserProfile } from '../types/domain.js';
import { verifyWebhookSignature } from '../utils/crypto.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  try {
    const userId = req.user!.id;
    const platform = typeof req.query.platform === 'string' ? req.query.platform : 'All';
    const opportunityType = typeof req.query.opportunityType === 'string' ? req.query.opportunityType : 'All';
    const workMode = typeof req.query.workMode === 'string' ? req.query.workMode : 'All';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const hideIneligible = req.query.hideIneligible === 'true';
    const minMatch = Number(req.query.minMatch || 0);
    const sort = req.query.sort === 'match' ? 'match' : 'newest';

    const profileRes = await db.query<UserProfile>(
      `SELECT * FROM public.user_profiles WHERE user_id = $1`,
      [userId]
    );
    const profile = profileRes.rows[0];

    const jobsRes = await db.query<JobListing>(
      `SELECT * FROM public.job_listings ORDER BY posted_at DESC LIMIT 100`
    );

    const appsRes = await db.query<Application>(
      `SELECT * FROM public.applications WHERE user_id = $1`,
      [userId]
    );
    const appByJobId = new Map<string, Application>();
    for (const app of appsRes.rows) {
      appByJobId.set(app.job_id, app);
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
      return {
        ...job,
        eligibility,
        applicationStatus: app?.status || null,
        applicationId: app?.id || null,
        applyMethod: app?.apply_method || null,
      };
    });

    if (platform !== 'All') {
      const allowedPlatforms = platform.split(',').map((p) => p.trim());
      enriched = enriched.filter((j) => allowedPlatforms.includes(j.platform));
    }
    if (opportunityType !== 'All') {
      enriched = enriched.filter((j) => j.opportunity_type === opportunityType);
    }
    if (workMode !== 'All') {
      const allowedModes = workMode.split(',').map((w) => w.trim());
      enriched = enriched.filter((j) => allowedModes.includes(j.work_mode));
    }
    if (search) {
      enriched = enriched.filter(
        (j) =>
          j.company.toLowerCase().includes(search) ||
          j.role_title.toLowerCase().includes(search) ||
          j.location.toLowerCase().includes(search) ||
          j.required_skills.some((s) => s.toLowerCase().includes(search))
      );
    }
    if (hideIneligible) {
      enriched = enriched.filter((j) => j.eligibility.isEligible);
    }
    if (minMatch > 0) {
      enriched = enriched.filter((j) => j.eligibility.matchScore >= minMatch);
    }

    if (sort === 'match') {
      enriched.sort((a, b) => b.eligibility.matchScore - a.eligibility.matchScore);
    } else {
      enriched.sort(
        (a, b) => new Date(b.posted_at).getTime() - new Date(a.posted_at).getTime()
      );
    }

    res.json({
      jobs: enriched,
      total: enriched.length,
    });
  } catch (err) {
    console.error('Get jobs error:', err);
    res.status(500).json({ error: 'Failed to load job feed' });
  }
});

router.post('/poll', requireAuth, async (req, res) => {
  try {
    const { inserted, skippedCount } = await jobIngestionService.pollAllPlatforms(2);
    const jobIds = inserted.map((j) => j.id);
    const automation =
      jobIds.length > 0
        ? await runAutoApplyForUser(req.user!.id, jobIds)
        : { autoAppliedCount: 0, queuedCount: 0, skippedDuplicates: 0 };

    res.json({
      ingestedCount: inserted.length,
      skippedDuplicates: skippedCount,
      newJobs: inserted,
      automation,
    });
  } catch (err) {
    console.error('Poll jobs error:', err);
    res.status(500).json({ error: 'Failed to poll platform feeds' });
  }
});

const webhookListingSchema = z.object({
  platform_job_id: z.string().min(1),
  company: z.string().min(1),
  company_domain: z.string().optional(),
  role_title: z.string().min(2),
  opportunity_type: z.enum(['Internship', 'Full-Time']),
  work_mode: z.enum(['Remote', 'Hybrid', 'On-Site']),
  location: z.string().min(1),
  stipend_or_ctc_label: z.string().min(1),
  compensation_monthly_equiv: z.number().int().nonnegative().default(0),
  compensation_annual_equiv: z.number().int().nonnegative().default(0),
  min_cgpa: z.number().min(0).max(10).default(0),
  no_active_backlogs_required: z.boolean().default(true),
  eligible_batches: z.array(z.number().int()).default([2026, 2027]),
  required_skills: z.array(z.string()).default([]),
  preferred_skills: z.array(z.string()).default([]),
  description: z.string().min(5),
  apply_url: z.string().url(),
});

router.post('/webhook/:platform', async (req, res) => {
  try {
    const platformParam = req.params.platform;
    const validPlatforms = ['LinkedIn', 'Internshala', 'Unstop', 'Indeed', 'Glassdoor'] as const;
    const matchedPlatform = validPlatforms.find(
      (p) => p.toLowerCase() === platformParam.toLowerCase()
    );
    if (!matchedPlatform) {
      res.status(400).json({ error: `Unsupported platform: ${platformParam}` });
      return;
    }

    const sig = req.header('x-applypulse-signature') || req.header('x-webhook-secret');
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

    const result = await jobIngestionService.upsertJobs(
      validated.data.map((item) => ({
        ...item,
        platform: matchedPlatform,
        posted_at: new Date().toISOString(),
        source_metadata: { ingestedVia: 'webhook', platform: matchedPlatform },
      }))
    );

    if (result.inserted.length > 0) {
      await runAutoApplyForAllActiveUsers(result.inserted.map((j) => j.id));
    }

    res.status(201).json({
      ingestedCount: result.inserted.length,
      deduplicatedSkipped: result.skippedCount,
      listings: result.inserted,
    });
  } catch (err) {
    console.error('Webhook ingest error:', err);
    res.status(500).json({ error: 'Webhook ingestion failed' });
  }
});

export default router;
