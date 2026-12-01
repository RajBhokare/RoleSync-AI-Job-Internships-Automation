import { db } from '../db/client.js';
import type {
  Application,
  EligibilityBreakdown,
  JobListing,
  User,
  UserProfile,
} from '../types/domain.js';
import { evaluateEligibility } from './eligibilityEngine.js';
import { generateOutreachDraft, generateTailoredPitch } from './pitchService.js';
import { listQaVaultEntries, mapQaAnswersForPayload } from './qaVaultService.js';

export function buildStandardApplicationPayload(
  user: User,
  profile: UserProfile,
  job: JobListing,
  tailoredPitch: string,
  qaAnswers: Record<string, string> = {}
): Record<string, unknown> {
  return {
    targetPlatform: job.primary_platform,
    sources: job.sources,
    externalJobId: job.sources?.[0]?.external_id || job.id,
    company: job.company_name,
    roleTitle: job.title,
    candidate: {
      fullName: user.full_name,
      email: user.email,
      phone: profile.phone,
      degree: profile.degree,
      branch: profile.branch,
      currentYear: profile.current_year,
      graduationYear: profile.graduation_year,
      cgpa: Number(profile.cgpa),
      hasActiveBacklogs: profile.has_active_backlogs,
      skills: profile.skills,
      githubUrl: profile.github_url,
      linkedinUrl: profile.linkedin_url,
      portfolioUrl: profile.portfolio_url,
    },
    resume: {
      filename: profile.resume_filename || 'profile_resume.pdf',
      version: profile.resume_version || 1,
      storagePath: profile.resume_storage_path || null,
    },
    coverPitch: tailoredPitch,
    qaAnswers,
    submittedVia: 'RoleSync Automation Engine',
  };
}

export async function findCrossPlatformDuplicate(
  userId: string,
  companyNormalized: string,
  roleNormalized: string,
  excludeJobId?: string
): Promise<Application | null> {
  const { rows } = await db.query<Application>(
    `SELECT * FROM public.applications
     WHERE user_id = $1
       AND company_normalized = $2
       AND role_normalized = $3
       AND status IN ('Submitted', 'Shortlisted / OA', 'Approved / Offer')
       AND ($4::uuid IS NULL OR job_id <> $4::uuid)
     LIMIT 1`,
    [userId, companyNormalized, roleNormalized, excludeJobId ?? null]
  );
  return rows[0] || null;
}

export async function runAutoApplyForUser(
  userId: string,
  targetJobIds?: string[]
): Promise<{ autoAppliedCount: number; queuedCount: number; skippedDuplicates: number }> {
  const userRes = await db.query<User>(
    `SELECT id, email, full_name, avatar_url, auth_provider, onboarding_completed, created_at, updated_at
     FROM public.users WHERE id = $1`,
    [userId]
  );
  const user = userRes.rows[0];
  if (!user) return { autoAppliedCount: 0, queuedCount: 0, skippedDuplicates: 0 };

  const profileRes = await db.query<UserProfile>(
    `SELECT * FROM public.user_profiles WHERE user_id = $1`,
    [userId]
  );
  const profile = profileRes.rows[0];
  if (!profile) return { autoAppliedCount: 0, queuedCount: 0, skippedDuplicates: 0 };

  const jobsQuery =
    targetJobIds && targetJobIds.length > 0
      ? await db.query<JobListing>(
          `SELECT * FROM public.job_listings
           WHERE id = ANY($1::uuid[]) AND is_active = TRUE AND expires_at > NOW()
           ORDER BY posted_at DESC`,
          [targetJobIds]
        )
      : await db.query<JobListing>(
          `SELECT * FROM public.job_listings
           WHERE is_active = TRUE AND expires_at > NOW()
           ORDER BY posted_at DESC LIMIT 35`
        );

  const qaEntries = await listQaVaultEntries(userId);
  const qaAnswers = mapQaAnswersForPayload(qaEntries);

  let autoAppliedCount = 0;
  let queuedCount = 0;
  let skippedDuplicates = 0;

  for (const job of jobsQuery.rows) {
    const existing = await db.query<Application>(
      `SELECT * FROM public.applications WHERE user_id = $1 AND job_id = $2`,
      [userId, job.id]
    );
    if (existing.rows[0]) continue;

    const eligibility: EligibilityBreakdown = evaluateEligibility(job, profile);
    if (!eligibility.isEligible) continue;

    const shouldAutoApply =
      profile.automation_mode === 'auto_apply' &&
      !profile.auto_apply_paused &&
      eligibility.matchScore >= Number(profile.auto_apply_threshold || 85);

    const shouldQueue = eligibility.matchScore >= 60;

    if (!shouldAutoApply && !shouldQueue) continue;

    const duplicate = await findCrossPlatformDuplicate(
      userId,
      job.company_normalized,
      job.role_normalized,
      job.id
    );

    if (duplicate && shouldAutoApply) {
      skippedDuplicates += 1;
      await db.query(
        `INSERT INTO public.application_logs (user_id, application_id, job_id, event_type, message, metadata)
         VALUES ($1, $2, $3, 'duplicate_skipped', $4, $5::jsonb)`,
        [
          userId,
          duplicate.id,
          job.id,
          `Skipped auto-apply for ${job.company_name} (${job.title}) on ${job.primary_platform}: already active via another platform.`,
          JSON.stringify({ platform: job.primary_platform, existingStatus: duplicate.status }),
        ]
      );
      continue;
    }

    const pitch = await generateTailoredPitch(user, profile, job, eligibility);
    const outreachDraft = await generateOutreachDraft(user, profile, job, eligibility);
    const payload = buildStandardApplicationPayload(user, profile, job, pitch, qaAnswers);

    if (shouldAutoApply) {
      const { rows } = await db.query<Application>(
        `INSERT INTO public.applications (
          user_id, job_id, company_normalized, role_normalized, status, apply_method,
          match_score, is_eligible, eligibility_breakdown, tailored_pitch, outreach_draft, application_payload,
          resume_filename, resume_version, applied_at, last_status_change_at
        ) VALUES (
          $1, $2, $3, $4, 'Submitted', 'auto_apply',
          $5, $6, $7::jsonb, $8, $9, $10::jsonb,
          $11, $12, NOW(), NOW()
        )
        ON CONFLICT (user_id, job_id) DO NOTHING
        RETURNING *`,
        [
          userId,
          job.id,
          job.company_normalized,
          job.role_normalized,
          eligibility.matchScore,
          eligibility.isEligible,
          JSON.stringify(eligibility),
          pitch,
          outreachDraft,
          JSON.stringify(payload),
          profile.resume_filename || 'profile_resume.pdf',
          profile.resume_version || 1,
        ]
      );
      if (rows[0]) {
        autoAppliedCount += 1;
        await db.query(
          `INSERT INTO public.application_logs (user_id, application_id, job_id, event_type, message, metadata)
           VALUES ($1, $2, $3, 'auto_applied', $4, $5::jsonb)`,
          [
            userId,
            rows[0].id,
            job.id,
            `Auto-applied to ${job.title} at ${job.company_name} (${job.primary_platform}) with ${eligibility.matchScore}% match.`,
            JSON.stringify({ matchScore: eligibility.matchScore, platform: job.primary_platform }),
          ]
        );
      }
    } else if (shouldQueue && !duplicate) {
      const { rows } = await db.query<Application>(
        `INSERT INTO public.applications (
          user_id, job_id, company_normalized, role_normalized, status, apply_method,
          match_score, is_eligible, eligibility_breakdown, tailored_pitch, outreach_draft, application_payload,
          resume_filename, resume_version, applied_at, last_status_change_at
        ) VALUES (
          $1, $2, $3, $4, 'Discovered / Queued', 'one_click',
          $5, $6, $7::jsonb, $8, $9, $10::jsonb,
          $11, $12, NULL, NOW()
        )
        ON CONFLICT (user_id, job_id) DO NOTHING
        RETURNING *`,
        [
          userId,
          job.id,
          job.company_normalized,
          job.role_normalized,
          eligibility.matchScore,
          eligibility.isEligible,
          JSON.stringify(eligibility),
          pitch,
          outreachDraft,
          JSON.stringify(payload),
          profile.resume_filename || 'profile_resume.pdf',
          profile.resume_version || 1,
        ]
      );
      if (rows[0]) {
        queuedCount += 1;
        await db.query(
          `INSERT INTO public.application_logs (user_id, application_id, job_id, event_type, message, metadata)
           VALUES ($1, $2, $3, 'queued', $4, $5::jsonb)`,
          [
            userId,
            rows[0].id,
            job.id,
            `Queued ${job.title} at ${job.company_name} (${job.primary_platform}) for 1-click review (${eligibility.matchScore}% match).`,
            JSON.stringify({ matchScore: eligibility.matchScore, platform: job.primary_platform }),
          ]
        );
      }
    }
  }

  return { autoAppliedCount, queuedCount, skippedDuplicates };
}

export async function runAutoApplyForAllActiveUsers(jobIds?: string[]): Promise<void> {
  const { rows } = await db.query<{ id: string }>(
    `SELECT id FROM public.users WHERE onboarding_completed = TRUE`
  );
  for (const row of rows) {
    await runAutoApplyForUser(row.id, jobIds);
  }
}

export async function applyToJobOneClick(
  user: User,
  jobId: string,
  customPitch?: string,
  forceApplyDuplicate = false,
  queueOnly = false
): Promise<{ application: Application; duplicateWarning?: string }> {
  const profileRes = await db.query<UserProfile>(
    `SELECT * FROM public.user_profiles WHERE user_id = $1`,
    [user.id]
  );
  const profile = profileRes.rows[0];
  if (!profile) throw new Error('User profile not found');

  const jobRes = await db.query<JobListing>(
    `SELECT * FROM public.job_listings WHERE id = $1 AND is_active = TRUE AND expires_at > NOW()`,
    [jobId]
  );
  const job = jobRes.rows[0];
  if (!job) throw new Error('Job listing not found or expired');

  if (!queueOnly && !forceApplyDuplicate) {
    const dup = await findCrossPlatformDuplicate(
      user.id,
      job.company_normalized,
      job.role_normalized,
      job.id
    );
    if (dup) {
      const err = new Error(
        `You already applied to ${job.company_name} (${job.title}) on another platform.`
      ) as Error & { statusCode?: number };
      err.statusCode = 409;
      throw err;
    }
  }

  const qaEntries = await listQaVaultEntries(user.id);
  const qaAnswers = mapQaAnswersForPayload(qaEntries);

  const eligibility = evaluateEligibility(job, profile);
  const pitch =
    customPitch?.trim() || (await generateTailoredPitch(user, profile, job, eligibility));
  const outreachDraft = await generateOutreachDraft(user, profile, job, eligibility);
  const payload = buildStandardApplicationPayload(user, profile, job, pitch, qaAnswers);
  const targetStatus = queueOnly ? 'Discovered / Queued' : 'Submitted';

  const { rows } = await db.query<Application>(
    `INSERT INTO public.applications (
      user_id, job_id, company_normalized, role_normalized, status, apply_method,
      match_score, is_eligible, eligibility_breakdown, tailored_pitch, outreach_draft, application_payload,
      resume_filename, resume_version, applied_at, last_status_change_at
    ) VALUES (
      $1, $2, $3, $4, $5, 'one_click',
      $6, $7, $8::jsonb, $9, $10, $11::jsonb,
      $12, $13, ${queueOnly ? 'NULL' : 'NOW()'}, NOW()
    )
    ON CONFLICT (user_id, job_id) DO UPDATE SET
      status = EXCLUDED.status,
      apply_method = 'one_click',
      match_score = EXCLUDED.match_score,
      is_eligible = EXCLUDED.is_eligible,
      eligibility_breakdown = EXCLUDED.eligibility_breakdown,
      tailored_pitch = EXCLUDED.tailored_pitch,
      outreach_draft = COALESCE(NULLIF(public.applications.outreach_draft, ''), EXCLUDED.outreach_draft),
      application_payload = EXCLUDED.application_payload,
      resume_filename = EXCLUDED.resume_filename,
      resume_version = EXCLUDED.resume_version,
      applied_at = CASE WHEN EXCLUDED.status = 'Submitted' THEN COALESCE(public.applications.applied_at, NOW()) ELSE public.applications.applied_at END,
      last_status_change_at = NOW()
    RETURNING *`,
    [
      user.id,
      job.id,
      job.company_normalized,
      job.role_normalized,
      targetStatus,
      eligibility.matchScore,
      eligibility.isEligible,
      JSON.stringify(eligibility),
      pitch,
      outreachDraft,
      JSON.stringify(payload),
      profile.resume_filename || 'profile_resume.pdf',
      profile.resume_version || 1,
    ]
  );

  const application = rows[0];
  await db.query(
    `INSERT INTO public.application_logs (user_id, application_id, job_id, event_type, message, metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [
      user.id,
      application.id,
      job.id,
      queueOnly ? 'queued' : 'manual_applied',
      queueOnly
        ? `Queued ${job.title} at ${job.company_name} (${job.primary_platform}) for Auto-Apply / 1-Click approval.`
        : `1-Click Applied to ${job.title} at ${job.company_name} (${job.primary_platform}).`,
      JSON.stringify({ matchScore: eligibility.matchScore, platform: job.primary_platform }),
    ]
  );

  return { application };
}
