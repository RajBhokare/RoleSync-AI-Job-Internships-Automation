import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import {
  applyToJobOneClick,
  buildStandardApplicationPayload,
  findCrossPlatformDuplicate,
  runAutoApplyForUser,
} from '../services/autoApplyService.js';
import { analyzeAtsKeywords } from '../services/atsAnalyzer.js';
import { evaluateEligibility } from '../services/eligibilityEngine.js';
import {
  generateInterviewPrepBrief,
  generateOutreachDraft,
  generateTailoredBullets,
  generateTailoredPitch,
  type PitchTone,
} from '../services/pitchService.js';
import { listQaVaultEntries, mapQaAnswersForPayload } from '../services/qaVaultService.js';
import type {
  Application,
  ApplicationLog,
  FilteredEmail,
  JobListing,
  JobSource,
  PlatformSlug,
  UserProfile,
} from '../types/domain.js';

const router = Router();

function formatPlatformDisplay(slug: PlatformSlug | string): string {
  switch (slug) {
    case 'linkedin':
      return 'LinkedIn';
    case 'internshala':
      return 'Internshala';
    case 'unstop':
      return 'Unstop';
    case 'indeed':
      return 'Indeed';
    case 'glassdoor':
      return 'Glassdoor';
    case 'remotive':
      return 'Remotive';
    case 'arbeitnow':
      return 'Arbeitnow';
    case 'himalayas':
      return 'Himalayas';
    default:
      return slug;
  }
}

function formatWorkModeDisplay(mode: string): string {
  if (mode === 'remote') return 'Remote';
  if (mode === 'hybrid') return 'Hybrid';
  return 'On-Site';
}

function formatOppTypeDisplay(t: string): string {
  return t === 'internship' ? 'Internship' : 'Full-Time';
}

interface JoinedAppRow extends Application {
  primary_platform: PlatformSlug;
  sources: JobSource[];
  company_name: string;
  company_domain: string;
  company_logo_color: string;
  company_logo: string | null;
  title: string;
  opportunity_type: string;
  work_mode: string;
  locations: string[];
  compensation: string;
  posted_at: string;
  expires_at: string;
  verified_apply_url: string;
  description_snippet: string;
  required_skills: string[];
  min_cgpa: number | null;
  eligible_batches: string[];
  email_count?: number;
}

function mapJoinedAppForClient(row: JoinedAppRow) {
  return {
    ...row,
    platform: formatPlatformDisplay(row.primary_platform),
    primary_platform: row.primary_platform,
    sources: row.sources || [],
    company: row.company_name,
    role_title: row.title,
    opportunity_type: formatOppTypeDisplay(row.opportunity_type),
    work_mode: formatWorkModeDisplay(row.work_mode),
    location: (row.locations || []).join(', ') || 'Remote',
    stipend_or_ctc_label: row.compensation,
    apply_url: row.verified_apply_url || row.sources?.[0]?.apply_url || '#',
    description: row.description_snippet,
  };
}

router.get('/', requireAuth, async (req, res) => {
  try {
    const userId = req.user!.id;
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'All';
    const platformFilter = typeof req.query.platform === 'string' ? req.query.platform : 'All';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    const { rows } = await db.query<JoinedAppRow>(
      `SELECT
        a.*,
        j.primary_platform, j.sources, j.company_name, j.company_domain, j.company_logo_color,
        j.company_logo, j.title, j.opportunity_type, j.work_mode, j.locations,
        j.compensation, j.posted_at, j.expires_at, j.verified_apply_url, j.description_snippet,
        j.required_skills, j.min_cgpa, j.eligible_batches,
        (
          SELECT COUNT(*)::int FROM public.filtered_emails fe
          WHERE fe.linked_application_id = a.id AND fe.user_id = a.user_id
        ) AS email_count
       FROM public.applications a
       JOIN public.job_listings j ON j.id = a.job_id
       WHERE a.user_id = $1 AND a.status <> 'Dismissed'
       ORDER BY a.last_status_change_at DESC, a.created_at DESC`,
      [userId]
    );

    const mappedRows = rows.map(mapJoinedAppForClient);

    const profileRes = await db.query(
      `SELECT * FROM public.user_profiles WHERE user_id = $1`,
      [userId]
    );

    const newJobsTodayRes = await db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM public.job_listings
       WHERE is_active = TRUE AND expires_at > NOW() AND posted_at >= NOW() - INTERVAL '24 hours'`
    );

    const kpis = {
      newEligibleToday: parseInt(newJobsTodayRes.rows[0]?.count || '0', 10),
      autoApplied: mappedRows.filter(
        (r) => r.apply_method === 'auto_apply' && r.status !== 'Discovered / Queued'
      ).length,
      submitted: mappedRows.filter((r) => r.status === 'Submitted').length,
      underReviewAssessment: mappedRows.filter((r) => r.status === 'Shortlisted / OA').length,
      approvedOffers: mappedRows.filter((r) => r.status === 'Approved / Offer').length,
      rejected: mappedRows.filter((r) => r.status === 'Rejected').length,
      queued: mappedRows.filter((r) => r.status === 'Discovered / Queued').length,
      totalActive: mappedRows.length,
      autoApplyPaused: Boolean(profileRes.rows[0]?.auto_apply_paused),
    };

    let filtered = mappedRows;
    if (statusFilter !== 'All') {
      filtered = filtered.filter((r) => r.status === statusFilter);
    }
    if (platformFilter !== 'All') {
      filtered = filtered.filter(
        (r) => r.platform.toLowerCase() === platformFilter.toLowerCase()
      );
    }
    if (search) {
      filtered = filtered.filter(
        (r) =>
          r.company.toLowerCase().includes(search) ||
          r.role_title.toLowerCase().includes(search) ||
          r.platform.toLowerCase().includes(search)
      );
    }

    res.json({ applications: filtered, kpis });
  } catch (err) {
    console.error('Get applications error:', err);
    res.status(500).json({ error: 'Failed to load applications' });
  }
});

router.get('/logs', requireAuth, async (req, res) => {
  try {
    const { rows } = await db.query<ApplicationLog>(
      `SELECT * FROM public.application_logs
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [req.user!.id]
    );
    res.json({ logs: rows });
  } catch (err) {
    console.error('Get logs error:', err);
    res.status(500).json({ error: 'Failed to fetch execution logs' });
  }
});

function escapeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

router.get('/export.csv', requireAuth, async (req, res) => {
  try {
    const { rows } = await db.query<JoinedAppRow>(
      `SELECT
        a.*,
        j.primary_platform, j.sources, j.company_name, j.company_domain, j.company_logo_color,
        j.company_logo, j.title, j.opportunity_type, j.work_mode, j.locations,
        j.compensation, j.posted_at, j.expires_at, j.verified_apply_url, j.description_snippet,
        j.required_skills, j.min_cgpa, j.eligible_batches
       FROM public.applications a
       JOIN public.job_listings j ON j.id = a.job_id
       WHERE a.user_id = $1 AND a.status <> 'Dismissed'
       ORDER BY a.last_status_change_at DESC, a.created_at DESC`,
      [req.user!.id]
    );

    const header = [
      'Company',
      'Role',
      'Platform',
      'Type',
      'Work Mode',
      'Location',
      'Compensation',
      'Status',
      'Interview Round',
      'Match Score (%)',
      'Apply Method',
      'Applied At',
      'Verified Apply URL',
    ];
    const lines = [header.join(',')];
    for (const r of rows) {
      lines.push(
        [
          r.company_name,
          r.title,
          formatPlatformDisplay(r.primary_platform),
          formatOppTypeDisplay(r.opportunity_type),
          formatWorkModeDisplay(r.work_mode),
          (r.locations || []).join(' | '),
          r.compensation,
          r.status,
          r.interview_round || 0,
          r.match_score,
          r.apply_method,
          r.applied_at || '',
          r.verified_apply_url || '',
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="rolesync-applications.csv"');
    res.send(lines.join('\r\n'));
  } catch (err) {
    console.error('Export CSV error:', err);
    res.status(500).json({ error: 'Failed to export applications CSV' });
  }
});

router.get('/:id/prep-brief', requireAuth, async (req, res) => {
  try {
    const userId = req.user!.id;
    const [appRes, profileRes] = await Promise.all([
      db.query<JoinedAppRow>(
        `SELECT a.*,
                j.primary_platform, j.sources, j.company_name, j.company_domain, j.company_logo_color,
                j.company_logo, j.title, j.opportunity_type, j.work_mode, j.locations, j.compensation,
                j.min_cgpa, j.no_active_backlogs_required, j.eligible_batches,
                j.required_skills, j.verified_apply_url, j.description_snippet, j.posted_at, j.expires_at
         FROM public.applications a
         JOIN public.job_listings j ON j.id = a.job_id
         WHERE a.id = $1 AND a.user_id = $2`,
        [req.params.id, userId]
      ),
      db.query<UserProfile>(`SELECT * FROM public.user_profiles WHERE user_id = $1`, [userId]),
    ]);

    const row = appRes.rows[0];
    const profile = profileRes.rows[0];
    if (!row || !profile) {
      res.status(404).json({ error: 'Application or profile not found' });
      return;
    }

    const jobStub = {
      ...row,
      company_name: row.company_name,
      title: row.title,
    } as unknown as JobListing;
    const eligibility = row.eligibility_breakdown || evaluateEligibility(jobStub, profile);
    const brief = await generateInterviewPrepBrief(profile, jobStub, eligibility);
    const tailoredBullets = generateTailoredBullets(profile, jobStub, eligibility);

    res.json({ brief, tailoredBullets });
  } catch (err) {
    console.error('Prep brief error:', err);
    res.status(500).json({ error: 'Failed to generate interview prep brief' });
  }
});

router.get('/:id', requireAuth, async (req, res) => {
  try {
    const userId = req.user!.id;
    const appRes = await db.query<JoinedAppRow>(
      `SELECT a.*,
              j.primary_platform, j.sources, j.company_name, j.company_domain, j.company_logo_color,
              j.company_logo, j.title, j.opportunity_type, j.work_mode, j.locations, j.compensation,
              j.min_cgpa, j.no_active_backlogs_required, j.eligible_batches,
              j.required_skills, j.verified_apply_url, j.description_snippet, j.posted_at, j.expires_at
       FROM public.applications a
       JOIN public.job_listings j ON j.id = a.job_id
       WHERE a.id = $1 AND a.user_id = $2`,
      [req.params.id, userId]
    );

    const row = appRes.rows[0];
    if (!row) {
      res.status(404).json({ error: 'Application not found' });
      return;
    }

    const logsRes = await db.query<ApplicationLog>(
      `SELECT * FROM public.application_logs
       WHERE application_id = $1 AND user_id = $2
       ORDER BY created_at DESC`,
      [row.id, userId]
    );

    const emailsRes = await db.query<FilteredEmail>(
      `SELECT * FROM public.filtered_emails
       WHERE linked_application_id = $1 AND user_id = $2
       ORDER BY received_at DESC`,
      [row.id, userId]
    );

    const profileRes = await db.query<UserProfile>(
      `SELECT * FROM public.user_profiles WHERE user_id = $1`,
      [userId]
    );
    const profile = profileRes.rows[0];
    const atsAnalysis = profile
      ? analyzeAtsKeywords(
          {
            title: row.title,
            description_snippet: row.description_snippet,
            required_skills: row.required_skills,
          },
          profile
        )
      : undefined;

    res.json({
      application: { ...mapJoinedAppForClient(row), atsAnalysis },
      logs: logsRes.rows,
      emails: emailsRes.rows,
    });
  } catch (err) {
    console.error('Get application detail error:', err);
    res.status(500).json({ error: 'Failed to load application details' });
  }
});

router.post('/apply', requireAuth, async (req, res) => {
  try {
    const schema = z.object({
      jobId: z.string().uuid(),
      customPitch: z.string().max(1500).optional(),
      forceDuplicate: z.boolean().optional(),
      queueOnly: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid jobId is required' });
      return;
    }

    const result = await applyToJobOneClick(
      req.user!,
      parsed.data.jobId,
      parsed.data.customPitch,
      Boolean(parsed.data.forceDuplicate),
      Boolean(parsed.data.queueOnly)
    );
    res.status(201).json(result);
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode || 400;
    res.status(status).json({ error: err instanceof Error ? err.message : 'Failed to apply' });
  }
});

router.post('/run-auto-apply', requireAuth, async (req, res) => {
  try {
    const summary = await runAutoApplyForUser(req.user!.id);
    res.json({ summary });
  } catch (err) {
    console.error('Run auto-apply error:', err);
    res.status(500).json({ error: 'Auto-apply execution failed' });
  }
});

router.post('/approve-all', requireAuth, async (req, res) => {
  try {
    const userId = req.user!.id;
    const queuedRes = await db.query<
      Application & { company_name: string; title: string; primary_platform: string }
    >(
      `SELECT a.*, j.company_name, j.title, j.primary_platform
       FROM public.applications a
       JOIN public.job_listings j ON j.id = a.job_id
       WHERE a.user_id = $1 AND a.status = 'Discovered / Queued'`,
      [userId]
    );

    let approvedCount = 0;
    let skippedDuplicates = 0;

    for (const app of queuedRes.rows) {
      const dup = await findCrossPlatformDuplicate(
        userId,
        app.company_normalized,
        app.role_normalized,
        app.job_id
      );
      if (dup) {
        skippedDuplicates += 1;
        continue;
      }

      await db.query(
        `UPDATE public.applications
         SET status = 'Submitted', apply_method = 'one_click', applied_at = NOW(), last_status_change_at = NOW()
         WHERE id = $1 AND user_id = $2`,
        [app.id, userId]
      );
      await db.query(
        `INSERT INTO public.application_logs (user_id, application_id, job_id, event_type, message, metadata)
         VALUES ($1, $2, $3, 'manual_applied', $4, $5::jsonb)`,
        [
          userId,
          app.id,
          app.job_id,
          `Batch approved & submitted ${app.title} at ${app.company_name} (${app.primary_platform}).`,
          JSON.stringify({ platform: app.primary_platform }),
        ]
      );
      approvedCount += 1;
    }

    res.json({ approvedCount, skippedDuplicates });
  } catch (err) {
    console.error('Approve all error:', err);
    res.status(500).json({ error: 'Batch approval failed' });
  }
});

router.post('/:id/approve', requireAuth, async (req, res) => {
  try {
    const userId = req.user!.id;
    const customPitch = typeof req.body?.customPitch === 'string' ? req.body.customPitch.trim() : '';

    const appRes = await db.query<
      Application & { company_name: string; title: string; primary_platform: string }
    >(
      `SELECT a.*, j.company_name, j.title, j.primary_platform
       FROM public.applications a
       JOIN public.job_listings j ON j.id = a.job_id
       WHERE a.id = $1 AND a.user_id = $2`,
      [req.params.id, userId]
    );
    const app = appRes.rows[0];
    if (!app) {
      res.status(404).json({ error: 'Queued application not found' });
      return;
    }

    const dup = await findCrossPlatformDuplicate(
      userId,
      app.company_normalized,
      app.role_normalized,
      app.job_id
    );
    if (dup && !req.body?.forceDuplicate) {
      res.status(409).json({
        error: `Duplicate detected: you already have an active application for ${app.company_name} (${app.title}).`,
      });
      return;
    }

    const pitchToSave = customPitch || app.tailored_pitch;
    const { rows } = await db.query<Application>(
      `UPDATE public.applications
       SET status = 'Submitted',
           apply_method = 'one_click',
           tailored_pitch = $1,
           applied_at = COALESCE(applied_at, NOW()),
           last_status_change_at = NOW()
       WHERE id = $2 AND user_id = $3
       RETURNING *`,
      [pitchToSave, app.id, userId]
    );

    await db.query(
      `INSERT INTO public.application_logs (user_id, application_id, job_id, event_type, message, metadata)
       VALUES ($1, $2, $3, 'manual_applied', $4, $5::jsonb)`,
      [
        userId,
        app.id,
        app.job_id,
        `1-Click approved & submitted ${app.title} at ${app.company_name} (${app.primary_platform}).`,
        JSON.stringify({ platform: app.primary_platform }),
      ]
    );

    res.json({ application: rows[0] });
  } catch (err) {
    console.error('Approve application error:', err);
    res.status(500).json({ error: 'Failed to approve queued application' });
  }
});

router.patch('/:id/status', requireAuth, async (req, res) => {
  try {
    const schema = z.object({
      status: z.enum([
        'Discovered / Queued',
        'Submitted',
        'Shortlisted / OA',
        'Approved / Offer',
        'Rejected',
        'Dismissed',
      ]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }

    const userId = req.user!.id;
    const existing = await db.query<Application & { company_name: string; title: string }>(
      `SELECT a.*, j.company_name, j.title
       FROM public.applications a
       JOIN public.job_listings j ON j.id = a.job_id
       WHERE a.id = $1 AND a.user_id = $2`,
      [req.params.id, userId]
    );
    const current = existing.rows[0];
    if (!current) {
      res.status(404).json({ error: 'Application not found' });
      return;
    }

    const { rows } = await db.query<Application>(
      `UPDATE public.applications
       SET status = $1,
           applied_at = CASE WHEN $1 = 'Submitted' AND applied_at IS NULL THEN NOW() ELSE applied_at END,
           last_status_change_at = NOW()
       WHERE id = $2 AND user_id = $3
       RETURNING *`,
      [parsed.data.status, current.id, userId]
    );

    await db.query(
      `INSERT INTO public.application_logs (user_id, application_id, job_id, event_type, message, metadata)
       VALUES ($1, $2, $3, 'status_changed', $4, $5::jsonb)`,
      [
        userId,
        current.id,
        current.job_id,
        `Moved ${current.company_name} (${current.title}) from "${current.status}" to "${parsed.data.status}".`,
        JSON.stringify({ from: current.status, to: parsed.data.status }),
      ]
    );

    res.json({ application: rows[0] });
  } catch (err) {
    console.error('Update status error:', err);
    res.status(500).json({ error: 'Failed to update status' });
  }
});

router.patch('/:id/drafts', requireAuth, async (req, res) => {
  try {
    const schema = z.object({
      tailored_pitch: z.string().max(3000).optional(),
      outreach_draft: z.string().max(4000).optional(),
      regeneratePitchTone: z.enum(['concise', 'technical', 'direct']).optional(),
      regenerateOutreach: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid draft payload' });
      return;
    }

    const userId = req.user!.id;
    const appRes = await db.query<JoinedAppRow>(
      `SELECT a.*,
              j.primary_platform, j.sources, j.company_name, j.company_domain, j.company_logo_color,
              j.company_logo, j.title, j.opportunity_type, j.work_mode, j.locations, j.compensation,
              j.min_cgpa, j.no_active_backlogs_required, j.eligible_batches,
              j.required_skills, j.verified_apply_url, j.description_snippet, j.posted_at, j.expires_at
       FROM public.applications a
       JOIN public.job_listings j ON j.id = a.job_id
       WHERE a.id = $1 AND a.user_id = $2`,
      [req.params.id, userId]
    );
    const row = appRes.rows[0];
    if (!row) {
      res.status(404).json({ error: 'Application not found' });
      return;
    }

    const profileRes = await db.query<UserProfile>(
      `SELECT * FROM public.user_profiles WHERE user_id = $1`,
      [userId]
    );
    const profile = profileRes.rows[0];
    const jobStub = {
      ...row,
      company_name: row.company_name,
      title: row.title,
    } as unknown as JobListing;

    let nextPitch = parsed.data.tailored_pitch ?? row.tailored_pitch;
    let nextOutreach = parsed.data.outreach_draft ?? row.outreach_draft;

    if (profile && parsed.data.regeneratePitchTone) {
      const eligibility = evaluateEligibility(jobStub, profile);
      nextPitch = await generateTailoredPitch(
        req.user!,
        profile,
        jobStub,
        eligibility,
        parsed.data.regeneratePitchTone as PitchTone
      );
    }

    if (profile && parsed.data.regenerateOutreach) {
      const eligibility = evaluateEligibility(jobStub, profile);
      nextOutreach = await generateOutreachDraft(req.user!, profile, jobStub, eligibility);
    }

    const { rows } = await db.query<Application>(
      `UPDATE public.applications
       SET tailored_pitch = $1,
           outreach_draft = $2
       WHERE id = $3 AND user_id = $4
       RETURNING *`,
      [nextPitch, nextOutreach, row.id, userId]
    );

    res.json({ application: rows[0] });
  } catch (err) {
    console.error('Update drafts error:', err);
    res.status(500).json({ error: 'Failed to update pitch/outreach draft' });
  }
});

router.get('/preview-payload/:jobId', requireAuth, async (req, res) => {
  try {
    const [profileRes, jobRes, qaEntries] = await Promise.all([
      db.query<UserProfile>(`SELECT * FROM public.user_profiles WHERE user_id = $1`, [
        req.user!.id,
      ]),
      db.query<JobListing>(`SELECT * FROM public.job_listings WHERE id = $1`, [req.params.jobId]),
      listQaVaultEntries(req.user!.id),
    ]);
    if (!profileRes.rows[0] || !jobRes.rows[0]) {
      res.status(404).json({ error: 'Profile or job not found' });
      return;
    }
    const profile = profileRes.rows[0];
    const job = jobRes.rows[0];
    const eligibility = evaluateEligibility(job, profile);
    const [pitch, outreachDraft, interviewPrep] = await Promise.all([
      generateTailoredPitch(req.user!, profile, job, eligibility),
      generateOutreachDraft(req.user!, profile, job, eligibility),
      generateInterviewPrepBrief(profile, job, eligibility),
    ]);
    const tailoredBullets = generateTailoredBullets(profile, job, eligibility);
    const payload = buildStandardApplicationPayload(
      req.user!,
      profile,
      job,
      pitch,
      mapQaAnswersForPayload(qaEntries)
    );
    res.json({ payload, pitch, outreachDraft, tailoredBullets, interviewPrep });
  } catch {
    res.status(500).json({ error: 'Failed to generate payload preview' });
  }
});

export default router;
