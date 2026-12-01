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
import type { Application, ApplicationLog, FilteredEmail, JobListing } from '../types/domain.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  try {
    const userId = req.user!.id;
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'All';
    const platformFilter = typeof req.query.platform === 'string' ? req.query.platform : 'All';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    const { rows } = await db.query<
      Application & {
        platform: string;
        company: string;
        company_domain: string;
        company_logo_color: string;
        role_title: string;
        opportunity_type: string;
        work_mode: string;
        location: string;
        stipend_or_ctc_label: string;
        apply_url: string;
        posted_at: string;
        description: string;
        required_skills: string[];
        min_cgpa: number;
        eligible_batches: number[];
        email_count: number;
      }
    >(
      `SELECT
        a.*,
        j.platform, j.company, j.company_domain, j.company_logo_color,
        j.role_title, j.opportunity_type, j.work_mode, j.location,
        j.stipend_or_ctc_label, j.apply_url, j.posted_at, j.description,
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

    // Compute top KPI summary counts across all active applications
    const profileRes = await db.query(
      `SELECT * FROM public.user_profiles WHERE user_id = $1`,
      [userId]
    );
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const newJobsTodayRes = await db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM public.job_listings WHERE posted_at >= NOW() - INTERVAL '24 hours'`
    );

    const kpis = {
      newEligibleToday: parseInt(newJobsTodayRes.rows[0]?.count || '0', 10),
      autoApplied: rows.filter((r) => r.apply_method === 'auto_apply' && r.status !== 'Discovered / Queued').length,
      submitted: rows.filter((r) => r.status === 'Submitted').length,
      underReviewAssessment: rows.filter((r) => r.status === 'Shortlisted / OA').length,
      approvedOffers: rows.filter((r) => r.status === 'Approved / Offer').length,
      rejected: rows.filter((r) => r.status === 'Rejected').length,
      queued: rows.filter((r) => r.status === 'Discovered / Queued').length,
      totalActive: rows.length,
      autoApplyPaused: Boolean(profileRes.rows[0]?.auto_apply_paused),
    };

    let filtered = rows;
    if (statusFilter !== 'All') {
      filtered = filtered.filter((r) => r.status === statusFilter);
    }
    if (platformFilter !== 'All') {
      filtered = filtered.filter((r) => r.platform === platformFilter);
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

router.get('/:id', requireAuth, async (req, res) => {
  try {
    const userId = req.user!.id;
    const appRes = await db.query<Application & JobListing>(
      `SELECT a.*,
              j.platform, j.platform_job_id, j.company, j.company_domain, j.company_logo_color,
              j.role_title, j.opportunity_type, j.work_mode, j.location, j.stipend_or_ctc_label,
              j.min_cgpa, j.no_active_backlogs_required, j.eligible_batches,
              j.required_skills, j.preferred_skills, j.description, j.apply_url, j.posted_at
       FROM public.applications a
       JOIN public.job_listings j ON j.id = a.job_id
       WHERE a.id = $1 AND a.user_id = $2`,
      [req.params.id, userId]
    );

    const application = appRes.rows[0];
    if (!application) {
      res.status(404).json({ error: 'Application not found' });
      return;
    }

    const logsRes = await db.query<ApplicationLog>(
      `SELECT * FROM public.application_logs
       WHERE application_id = $1 AND user_id = $2
       ORDER BY created_at DESC`,
      [application.id, userId]
    );

    const emailsRes = await db.query<FilteredEmail>(
      `SELECT * FROM public.filtered_emails
       WHERE linked_application_id = $1 AND user_id = $2
       ORDER BY received_at DESC`,
      [application.id, userId]
    );

    res.json({
      application,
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
      Boolean(parsed.data.forceDuplicate)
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
    const queuedRes = await db.query<Application & { company: string; role_title: string; platform: string }>(
      `SELECT a.*, j.company, j.role_title, j.platform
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
          `Batch approved & submitted ${app.role_title} at ${app.company} (${app.platform}).`,
          JSON.stringify({ platform: app.platform }),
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

    const appRes = await db.query<Application & { company: string; role_title: string; platform: string }>(
      `SELECT a.*, j.company, j.role_title, j.platform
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
        error: `Duplicate detected: you already have an active application for ${app.company} (${app.role_title}).`,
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
        `1-Click approved & submitted ${app.role_title} at ${app.company} (${app.platform}).`,
        JSON.stringify({ platform: app.platform }),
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
    const existing = await db.query<Application & { company: string; role_title: string }>(
      `SELECT a.*, j.company, j.role_title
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
        `Moved ${current.company} (${current.role_title}) from "${current.status}" to "${parsed.data.status}".`,
        JSON.stringify({ from: current.status, to: parsed.data.status }),
      ]
    );

    res.json({ application: rows[0] });
  } catch (err) {
    console.error('Update status error:', err);
    res.status(500).json({ error: 'Failed to update status' });
  }
});

// Helper endpoint to preview standardized payload before applying
router.get('/preview-payload/:jobId', requireAuth, async (req, res) => {
  try {
    const profileRes = await db.query(`SELECT * FROM public.user_profiles WHERE user_id = $1`, [
      req.user!.id,
    ]);
    const jobRes = await db.query<JobListing>(`SELECT * FROM public.job_listings WHERE id = $1`, [
      req.params.jobId,
    ]);
    if (!profileRes.rows[0] || !jobRes.rows[0]) {
      res.status(404).json({ error: 'Profile or job not found' });
      return;
    }
    const payload = buildStandardApplicationPayload(
      req.user!,
      profileRes.rows[0] as never,
      jobRes.rows[0],
      ''
    );
    res.json({ payload });
  } catch {
    res.status(500).json({ error: 'Failed to generate payload preview' });
  }
});

export default router;
