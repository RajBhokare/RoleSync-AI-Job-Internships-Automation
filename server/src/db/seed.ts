import { db } from './client.js';
import { createUserWithProfile } from '../services/authService.js';
import { runAutoApplyForUser } from '../services/autoApplyService.js';
import { syncUserGmail } from '../services/gmailSyncService.js';
import { jobIngestionOrchestrator } from '../services/ingestion/jobIngestionOrchestrator.js';
import { ensureDefaultQaVaultForUser } from '../services/qaVaultService.js';
import type { User } from '../types/domain.js';

export const DEMO_USER_EMAIL = 'aarav.sharma@rolesync.dev';

export async function ensureDemoUserSeeded(): Promise<User> {
  await jobIngestionOrchestrator.ensureInitialListings();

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
      resume_text = 'Aarav Sharma B.Tech Computer Science and Engineering 8.65 CGPA Class of 2027. Skills: React, TypeScript, JavaScript, Node.js, Express.js, PostgreSQL, Python, Tailwind CSS, REST APIs, SQL, Git, Docker. Experience: Full Stack Intern at FinStack Labs (PostgreSQL composite indexes, React memoization). Projects: PulseMetrics Telemetry Engine (Node.js, PostgreSQL, React, Docker), CodeCollab Realtime IDE (WebSockets, TypeScript, Tailwind CSS).',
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
      auto_apply_paused = FALSE,
      watchlist_companies = '["Postman", "Razorpay", "Stripe"]'::jsonb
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
          highlights:
            'Reduced dashboard query latency by 42% using PostgreSQL composite indexes and React memoization.',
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

  await ensureDefaultQaVaultForUser(demoUser.id);

  // Run auto-apply & queueing on real verified listings currently in job_listings
  await runAutoApplyForUser(demoUser.id);

  // Connect sandbox Gmail & perform initial filtered sync for Career Inbox demo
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
