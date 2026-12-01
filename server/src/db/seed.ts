import { db } from './client.js';
import { createUserWithProfile } from '../services/authService.js';
import { runAutoApplyForUser } from '../services/autoApplyService.js';
import { syncUserGmail } from '../services/gmailSyncService.js';
import { jobIngestionService } from '../services/jobIngestionService.js';
import type { User } from '../types/domain.js';

export const DEMO_USER_EMAIL = 'aarav.sharma@applypulse.dev';

export async function ensureDemoUserSeeded(): Promise<User> {
  await jobIngestionService.ensureInitialListings();

  const existing = await db.query<User>(
    `SELECT id, email, full_name, avatar_url, auth_provider, onboarding_completed, created_at, updated_at
     FROM public.users WHERE LOWER(email) = LOWER($1)`,
    [DEMO_USER_EMAIL]
  );

  if (existing.rows[0]) {
    return existing.rows[0];
  }

  const demoUser = await createUserWithProfile({
    email: DEMO_USER_EMAIL,
    password: 'DemoPass123!',
    fullName: 'Aarav Sharma',
    authProvider: 'email',
    onboardingCompleted: true,
  });

  await db.query(
    `UPDATE public.user_profiles SET
      phone = '+91 98765 43210',
      degree = 'B.Tech',
      branch = 'Computer Science & Engineering',
      current_year = '3rd Year',
      graduation_year = 2027,
      cgpa = 8.65,
      percentage = 82.18,
      has_active_backlogs = FALSE,
      skills = $1::jsonb,
      projects = $2::jsonb,
      experience = $3::jsonb,
      education_history = $4::jsonb,
      github_url = 'https://github.com/aaravsharma-dev',
      linkedin_url = 'https://linkedin.com/in/aaravsharma-cse',
      portfolio_url = 'https://aaravsharma.dev',
      resume_filename = 'Aarav_Sharma_SDE_Resume_2027.pdf',
      resume_version = 2,
      resume_updated_at = NOW(),
      opportunity_type = 'Both',
      work_modes = '["Remote", "Hybrid"]'::jsonb,
      target_roles = '["Full Stack Developer", "Software Engineer", "Frontend Engineer", "Backend Developer"]'::jsonb,
      preferred_cities = '["Bengaluru", "Hyderabad", "Remote"]'::jsonb,
      min_stipend_monthly = 25000,
      min_ctc_annual = 1200000,
      automation_mode = 'auto_apply',
      auto_apply_threshold = 85,
      auto_apply_paused = FALSE
    WHERE user_id = $5`,
    [
      JSON.stringify([
        'React',
        'TypeScript',
        'JavaScript',
        'Node.js',
        'Express.js',
        'PostgreSQL',
        'Python',
        'Tailwind CSS',
        'REST APIs',
        'SQL',
        'Git',
        'Docker',
      ]),
      JSON.stringify([
        {
          name: 'PulseMetrics Telemetry Engine',
          description:
            'Built an event ingestion pipeline using Node.js, PostgreSQL, and React handling 10k events/min.',
          techStack: ['React', 'TypeScript', 'Node.js', 'PostgreSQL', 'Docker'],
        },
        {
          name: 'CodeCollab Realtime IDE',
          description:
            'Operational transform collaborative editor with WebSockets and syntax-aware diffing.',
          techStack: ['React', 'TypeScript', 'Tailwind CSS', 'Node.js'],
        },
      ]),
      JSON.stringify([
        {
          title: 'Full Stack Intern',
          company: 'FinStack Labs',
          duration: 'May 2026 – Jul 2026',
          highlights: 'Reduced dashboard query latency by 42% using PostgreSQL composite indexes and React memoization.',
        },
      ]),
      JSON.stringify([
        {
          institution: 'National Institute of Technology',
          degree: 'B.Tech',
          branch: 'Computer Science & Engineering',
          year: '2023 – 2027',
          score: '8.65 CGPA',
        },
      ]),
      demoUser.id,
    ]
  );

  // Trigger auto-apply & queueing on seeded listings
  await runAutoApplyForUser(demoUser.id);

  // Ensure demo spans all 5 Kanban statuses cleanly (including CRED for rejection sync demo)
  const credJob = await db.query<{ id: string; company_normalized: string; role_normalized: string }>(
    `SELECT id, company_normalized, role_normalized FROM public.job_listings WHERE company = 'CRED' LIMIT 1`
  );
  if (credJob.rows[0]) {
    await db.query(
      `INSERT INTO public.applications (
        user_id, job_id, company_normalized, role_normalized, status, apply_method,
        match_score, is_eligible, tailored_pitch, resume_filename, resume_version, applied_at
      ) VALUES (
        $1, $2, $3, $4, 'Submitted', 'one_click',
        78, TRUE, 'Applying for Backend Developer Intern at CRED with strong PostgreSQL and REST API experience.',
        'Aarav_Sharma_SDE_Resume_2027.pdf', 2, NOW() - INTERVAL '3 days'
      ) ON CONFLICT (user_id, job_id) DO NOTHING`,
      [demoUser.id, credJob.rows[0].id, credJob.rows[0].company_normalized, credJob.rows[0].role_normalized]
    );
  }

  // Ensure Atlassian is Submitted so receipt email links cleanly
  const atlassianJob = await db.query<{ id: string; company_normalized: string; role_normalized: string }>(
    `SELECT id, company_normalized, role_normalized FROM public.job_listings WHERE company = 'Atlassian' LIMIT 1`
  );
  if (atlassianJob.rows[0]) {
    await db.query(
      `UPDATE public.applications SET status = 'Submitted', applied_at = NOW() - INTERVAL '1 day'
       WHERE user_id = $1 AND job_id = $2`,
      [demoUser.id, atlassianJob.rows[0].id]
    );
  }

  // Connect sandbox Gmail & perform initial filtered sync so Career Inbox & auto-synced statuses are populated
  await db.query(
    `INSERT INTO public.gmail_tokens (
      user_id, gmail_address, connection_mode, scope, is_connected
    ) VALUES ($1, $2, 'sandbox', 'https://www.googleapis.com/auth/gmail.readonly', TRUE)
    ON CONFLICT (user_id) DO NOTHING`,
    [demoUser.id, 'aarav.sharma.cse@gmail.com']
  );

  await syncUserGmail(demoUser.id);

  return demoUser;
}
