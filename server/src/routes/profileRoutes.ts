import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { db } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { runAutoApplyForUser } from '../services/autoApplyService.js';
import { parseResumeBuffer } from '../services/resumeParserService.js';
import { readResumeFile, saveResumeFile } from '../services/storageService.js';
import type { UserProfile } from '../types/domain.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB max
  fileFilter: (_req, file, cb) => {
    const allowed = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain',
    ];
    const lower = file.originalname.toLowerCase();
    if (
      allowed.includes(file.mimetype) ||
      lower.endsWith('.pdf') ||
      lower.endsWith('.docx') ||
      lower.endsWith('.txt')
    ) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF, DOCX, or TXT resumes are supported'));
    }
  },
});

const profileUpdateSchema = z.object({
  full_name: z.string().min(2).max(100).optional(),
  phone: z.string().max(40).optional(),
  degree: z.string().min(1).max(60).optional(),
  branch: z.string().min(1).max(100).optional(),
  current_year: z.string().min(1).max(40).optional(),
  graduation_year: z.coerce.number().int().min(2020).max(2035).optional(),
  cgpa: z.coerce.number().min(0).max(10).optional(),
  percentage: z.coerce.number().min(0).max(100).optional(),
  has_active_backlogs: z.boolean().optional(),
  skills: z.array(z.string()).optional(),
  projects: z.array(z.any()).optional(),
  experience: z.array(z.any()).optional(),
  education_history: z.array(z.any()).optional(),
  github_url: z.string().max(250).optional(),
  linkedin_url: z.string().max(250).optional(),
  portfolio_url: z.string().max(250).optional(),
  opportunity_type: z.enum(['Internship', 'Full-Time', 'Both']).optional(),
  work_modes: z.array(z.enum(['Remote', 'Hybrid', 'On-Site'])).optional(),
  target_roles: z.array(z.string()).optional(),
  preferred_cities: z.array(z.string()).optional(),
  min_stipend_monthly: z.coerce.number().int().min(0).optional(),
  min_ctc_annual: z.coerce.number().int().min(0).optional(),
  automation_mode: z.enum(['auto_apply', 'queue_approval']).optional(),
  auto_apply_threshold: z.coerce.number().int().min(50).max(100).optional(),
  auto_apply_paused: z.boolean().optional(),
  watchlist_companies: z.array(z.string()).optional(),
  complete_onboarding: z.boolean().optional(),
  trigger_auto_apply: z.boolean().optional(),
});

router.get('/', requireAuth, async (req, res) => {
  try {
    const profile = await db.withUserContext(req.user!.id, async (tx) => {
      const { rows } = await tx.query<UserProfile>(
        `SELECT * FROM public.user_profiles WHERE user_id = $1`,
        [req.user!.id]
      );
      return rows[0] || null;
    });
    res.json({ profile });
  } catch (err) {
    console.error('Get profile error:', err);
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

router.put('/', requireAuth, async (req, res) => {
  try {
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile data' });
      return;
    }

    const d = parsed.data;
    const userId = req.user!.id;

    if (d.full_name) {
      await db.query(`UPDATE public.users SET full_name = $1 WHERE id = $2`, [d.full_name, userId]);
    }

    const updatedProfile = await db.withUserContext(userId, async (tx) => {
      const currentRes = await tx.query<UserProfile>(
        `SELECT * FROM public.user_profiles WHERE user_id = $1`,
        [userId]
      );
      const current = currentRes.rows[0];
      if (!current) throw new Error('Profile missing');

      const cgpaVal = d.cgpa ?? Number(current.cgpa);
      const pctVal = d.percentage ?? (d.cgpa !== undefined ? Number((d.cgpa * 9.5).toFixed(2)) : Number(current.percentage));

      const { rows } = await tx.query<UserProfile>(
        `UPDATE public.user_profiles SET
          phone = $1,
          degree = $2,
          branch = $3,
          current_year = $4,
          graduation_year = $5,
          cgpa = $6,
          percentage = $7,
          has_active_backlogs = $8,
          skills = $9::jsonb,
          projects = $10::jsonb,
          experience = $11::jsonb,
          education_history = $12::jsonb,
          github_url = $13,
          linkedin_url = $14,
          portfolio_url = $15,
          opportunity_type = $16,
          work_modes = $17::jsonb,
          target_roles = $18::jsonb,
          preferred_cities = $19::jsonb,
          min_stipend_monthly = $20,
          min_ctc_annual = $21,
          automation_mode = $22,
          auto_apply_threshold = $23,
          auto_apply_paused = $24,
          watchlist_companies = $25::jsonb
        WHERE user_id = $26
        RETURNING *`,
        [
          d.phone ?? current.phone,
          d.degree ?? current.degree,
          d.branch ?? current.branch,
          d.current_year ?? current.current_year,
          d.graduation_year ?? current.graduation_year,
          cgpaVal,
          pctVal,
          d.has_active_backlogs ?? current.has_active_backlogs,
          JSON.stringify(d.skills ?? current.skills),
          JSON.stringify(d.projects ?? current.projects),
          JSON.stringify(d.experience ?? current.experience),
          JSON.stringify(d.education_history ?? current.education_history),
          d.github_url ?? current.github_url,
          d.linkedin_url ?? current.linkedin_url,
          d.portfolio_url ?? current.portfolio_url,
          d.opportunity_type ?? current.opportunity_type,
          JSON.stringify(d.work_modes ?? current.work_modes),
          JSON.stringify(d.target_roles ?? current.target_roles),
          JSON.stringify(d.preferred_cities ?? current.preferred_cities),
          d.min_stipend_monthly ?? current.min_stipend_monthly,
          d.min_ctc_annual ?? current.min_ctc_annual,
          d.automation_mode ?? current.automation_mode,
          d.auto_apply_threshold ?? current.auto_apply_threshold,
          d.auto_apply_paused ?? current.auto_apply_paused,
          JSON.stringify(d.watchlist_companies ?? current.watchlist_companies ?? []),
          userId,
        ]
      );
      return rows[0];
    });

    if (d.complete_onboarding) {
      await db.query(`UPDATE public.users SET onboarding_completed = TRUE WHERE id = $1`, [userId]);
    }

    let automationSummary = null;
    if (d.complete_onboarding || d.trigger_auto_apply) {
      automationSummary = await runAutoApplyForUser(userId);
    }

    const userRes = await db.query(
      `SELECT id, email, full_name, avatar_url, auth_provider, onboarding_completed, created_at, updated_at
       FROM public.users WHERE id = $1`,
      [userId]
    );

    res.json({
      user: userRes.rows[0],
      profile: updatedProfile,
      automationSummary,
    });
  } catch (err) {
    console.error('Update profile error:', err);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

router.patch('/automation', requireAuth, async (req, res) => {
  try {
    const schema = z.object({
      auto_apply_paused: z.boolean().optional(),
      automation_mode: z.enum(['auto_apply', 'queue_approval']).optional(),
      auto_apply_threshold: z.coerce.number().int().min(50).max(100).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid automation settings' });
      return;
    }

    const d = parsed.data;
    const { rows } = await db.query<UserProfile>(
      `UPDATE public.user_profiles SET
        auto_apply_paused = COALESCE($1, auto_apply_paused),
        automation_mode = COALESCE($2, automation_mode),
        auto_apply_threshold = COALESCE($3, auto_apply_threshold)
       WHERE user_id = $4
       RETURNING *`,
      [
        d.auto_apply_paused ?? null,
        d.automation_mode ?? null,
        d.auto_apply_threshold ?? null,
        req.user!.id,
      ]
    );

    res.json({ profile: rows[0] });
  } catch (err) {
    console.error('Automation toggle error:', err);
    res.status(500).json({ error: 'Failed to update automation settings' });
  }
});

router.put('/watchlist', requireAuth, async (req, res) => {
  try {
    const schema = z.object({
      watchlist_companies: z.array(z.string().min(1).max(80)).optional(),
      toggleCompany: z.string().min(1).max(80).optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid watchlist payload' });
      return;
    }

    const userId = req.user!.id;
    const currentRes = await db.query<UserProfile>(
      `SELECT watchlist_companies FROM public.user_profiles WHERE user_id = $1`,
      [userId]
    );
    let nextList: string[] = Array.isArray(currentRes.rows[0]?.watchlist_companies)
      ? [...currentRes.rows[0].watchlist_companies!]
      : [];

    if (parsed.data.watchlist_companies) {
      nextList = Array.from(
        new Set(parsed.data.watchlist_companies.map((c) => c.trim()).filter(Boolean))
      );
    } else if (parsed.data.toggleCompany) {
      const target = parsed.data.toggleCompany.trim();
      const exists = nextList.some((c) => c.toLowerCase() === target.toLowerCase());
      nextList = exists
        ? nextList.filter((c) => c.toLowerCase() !== target.toLowerCase())
        : [...nextList, target];
    }

    const { rows } = await db.query<UserProfile>(
      `UPDATE public.user_profiles SET watchlist_companies = $1::jsonb WHERE user_id = $2 RETURNING *`,
      [JSON.stringify(nextList), userId]
    );
    res.json({ profile: rows[0], watchlist_companies: nextList });
  } catch (err) {
    console.error('Update watchlist error:', err);
    res.status(500).json({ error: 'Failed to update Company Watchlist' });
  }
});

router.post('/resume', requireAuth, upload.single('resume'), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Please attach a PDF, DOCX, or TXT resume file' });
      return;
    }

    const userId = req.user!.id;
    const { storagePath, provider } = await saveResumeFile(
      userId,
      req.file.originalname,
      req.file.mimetype,
      req.file.buffer
    );

    const parsed = await parseResumeBuffer(
      req.file.buffer,
      req.file.mimetype,
      req.file.originalname
    );

    const { rows } = await db.query<UserProfile>(
      `UPDATE public.user_profiles SET
        resume_filename = $1,
        resume_storage_path = $2,
        resume_mime_type = $3,
        resume_text = $4,
        resume_parsed_json = $5::jsonb,
        resume_version = resume_version + 1,
        resume_updated_at = NOW(),
        phone = COALESCE(NULLIF($6, ''), phone),
        degree = COALESCE(NULLIF($7, ''), degree),
        branch = COALESCE(NULLIF($8, ''), branch),
        current_year = COALESCE(NULLIF($9, ''), current_year),
        graduation_year = COALESCE($10, graduation_year),
        cgpa = COALESCE($11, cgpa),
        percentage = COALESCE($12, percentage),
        skills = CASE WHEN jsonb_array_length($13::jsonb) > 0 THEN $13::jsonb ELSE skills END,
        projects = CASE WHEN jsonb_array_length($14::jsonb) > 0 THEN $14::jsonb ELSE projects END,
        experience = CASE WHEN jsonb_array_length($15::jsonb) > 0 THEN $15::jsonb ELSE experience END,
        education_history = CASE WHEN jsonb_array_length($16::jsonb) > 0 THEN $16::jsonb ELSE education_history END,
        github_url = COALESCE(NULLIF($17, ''), github_url),
        linkedin_url = COALESCE(NULLIF($18, ''), linkedin_url),
        portfolio_url = COALESCE(NULLIF($19, ''), portfolio_url)
       WHERE user_id = $20
       RETURNING *`,
      [
        req.file.originalname,
        storagePath,
        req.file.mimetype,
        parsed.rawText.slice(0, 20000),
        JSON.stringify({ ...parsed, rawText: undefined }),
        parsed.phone || '',
        parsed.degree || '',
        parsed.branch || '',
        parsed.currentYear || '',
        parsed.graduationYear ?? null,
        parsed.cgpa ?? null,
        parsed.percentage ?? null,
        JSON.stringify(parsed.skills || []),
        JSON.stringify(parsed.projects || []),
        JSON.stringify(parsed.experience || []),
        JSON.stringify(parsed.educationHistory || []),
        parsed.githubUrl || '',
        parsed.linkedinUrl || '',
        parsed.portfolioUrl || '',
        userId,
      ]
    );

    res.json({
      profile: rows[0],
      extracted: {
        ...parsed,
        rawTextPreview: parsed.rawText.slice(0, 400),
      },
      storageProvider: provider,
    });
  } catch (err) {
    console.error('Resume upload error:', err);
    res.status(400).json({ error: err instanceof Error ? err.message : 'Resume parsing failed' });
  }
});

router.get('/resume/download', requireAuth, async (req, res) => {
  try {
    const { rows } = await db.query<UserProfile>(
      `SELECT resume_filename, resume_storage_path, resume_mime_type FROM public.user_profiles WHERE user_id = $1`,
      [req.user!.id]
    );
    const profile = rows[0];
    if (!profile?.resume_storage_path) {
      res.status(404).json({ error: 'No resume uploaded yet' });
      return;
    }

    const buffer = await readResumeFile(req.user!.id, profile.resume_storage_path);
    res.setHeader('Content-Type', profile.resume_mime_type || 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${profile.resume_filename || 'resume.pdf'}"`
    );
    res.send(buffer);
  } catch (err) {
    console.error('Resume download error:', err);
    res.status(404).json({ error: 'Resume file could not be retrieved' });
  }
});

export default router;
