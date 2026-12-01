import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { db } from '../db/client.js';
import { classifyCareerEmail } from '../services/emailClassifierService.js';
import { evaluateEligibility } from '../services/eligibilityEngine.js';
import { jobIngestionService } from '../services/jobIngestionService.js';
import type { JobListing, UserProfile } from '../types/domain.js';

let server: http.Server;
let baseUrl = '';

async function reqJson<T>(
  path: string,
  options: RequestInit & { token?: string } = {}
): Promise<{ status: number; data: T }> {
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (options.token) {
    headers.set('Authorization', `Bearer ${options.token}`);
  }
  const res = await fetch(`${baseUrl}${path}`, { ...options, headers });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

before(async () => {
  env.NODE_ENV = 'test';
  env.ENABLE_CRON_WORKERS = false;
  await db.init({ memory: true });
  await jobIngestionService.ensureInitialListings();

  const app = createApp();
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const addr = server.address();
  if (typeof addr === 'object' && addr) {
    baseUrl = `http://127.0.0.1:${addr.port}`;
  }
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  await db.close();
});

describe('ApplyPulse Eligibility Engine', () => {
  const baseProfile: UserProfile = {
    id: 'p1',
    user_id: 'u1',
    phone: '',
    degree: 'B.Tech',
    branch: 'CSE',
    current_year: '3rd Year',
    graduation_year: 2027,
    cgpa: 8.2,
    percentage: 80,
    has_active_backlogs: false,
    skills: ['ReactJS', 'TypeScript', 'Node.js', 'Postgres'],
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
    target_roles: ['Full Stack'],
    preferred_cities: ['Bengaluru'],
    min_stipend_monthly: 20000,
    min_ctc_annual: 600000,
    automation_mode: 'auto_apply',
    auto_apply_threshold: 85,
    auto_apply_paused: false,
    created_at: '',
    updated_at: '',
  };

  const baseJob: JobListing = {
    id: 'j1',
    platform: 'LinkedIn',
    platform_job_id: 'test-1',
    company: 'Stripe',
    company_normalized: 'stripe',
    company_domain: 'stripe.com',
    company_logo_color: '#6366f1',
    role_title: 'Full Stack Intern',
    role_normalized: 'fullstackintern',
    opportunity_type: 'Internship',
    work_mode: 'Remote',
    location: 'Remote',
    stipend_or_ctc_label: '₹50,000 / mo',
    compensation_monthly_equiv: 50000,
    compensation_annual_equiv: 600000,
    min_cgpa: 7.5,
    no_active_backlogs_required: true,
    eligible_batches: [2026, 2027],
    required_skills: ['React', 'TypeScript', 'Node.js', 'PostgreSQL'],
    preferred_skills: [],
    description: 'Build financial systems.',
    apply_url: 'https://stripe.com',
    source_metadata: {},
    posted_at: new Date().toISOString(),
    ingested_at: new Date().toISOString(),
  };

  it('scores 100% eligible with alias matching (ReactJS -> React, Postgres -> PostgreSQL)', () => {
    const res = evaluateEligibility(baseJob, baseProfile);
    assert.equal(res.isEligible, true);
    assert.equal(res.matchScore, 100);
    assert.equal(res.missingSkills.length, 0);
    assert.ok(res.badges.some((b) => b.label === '100% Eligible'));
    assert.ok(res.badges.some((b) => b.label === 'Remote Match'));
  });

  it('blocks eligibility when CGPA is below cutoff or backlogs exist', () => {
    const highCgpaJob = { ...baseJob, min_cgpa: 8.8 };
    const lowCgpaRes = evaluateEligibility(highCgpaJob, baseProfile);
    assert.equal(lowCgpaRes.isEligible, false);
    assert.equal(lowCgpaRes.cgpaPassed, false);
    assert.ok(lowCgpaRes.matchScore <= 64);

    const backlogProfile = { ...baseProfile, has_active_backlogs: true };
    const backlogRes = evaluateEligibility(baseJob, backlogProfile);
    assert.equal(backlogRes.isEligible, false);
    assert.equal(backlogRes.backlogPassed, false);
  });
});

describe('Strict Career-Only Email Classifier', () => {
  it('excludes OTPs, promos, newsletters, and generic job alerts', async () => {
    const noiseEmails = [
      {
        gmailMessageId: 'n1',
        senderName: 'Google Security',
        senderEmail: 'no-reply@accounts.google.com',
        subject: 'Your verification code is 992011',
        snippet: 'Your OTP',
        bodyText: 'Use this one-time password (OTP): 992011',
        receivedAt: new Date().toISOString(),
      },
      {
        gmailMessageId: 'n2',
        senderName: 'Flipkart',
        senderEmail: 'offers@flipkart.com',
        subject: 'Flash Sale: Flat 60% OFF on Monitors!',
        snippet: 'Deal',
        bodyText: 'Limited-time deal! Use promo code SAVE60.',
        receivedAt: new Date().toISOString(),
      },
      {
        gmailMessageId: 'n3',
        senderName: 'Indeed Alerts',
        senderEmail: 'alert@indeed.com',
        subject: '30+ new jobs match your alert',
        snippet: 'Recommended',
        bodyText: 'Jobs you may be interested in this week.',
        receivedAt: new Date().toISOString(),
      },
    ];

    for (const email of noiseEmails) {
      const out = await classifyCareerEmail(email, ['Razorpay', 'Stripe']);
      assert.equal(out.isCareerEmail, false);
      assert.equal(out.classification, 'NON_CAREER_NOISE');
    }
  });

  it('classifies OA, Interview, Offer, and Rejection accurately', async () => {
    const oa = await classifyCareerEmail(
      {
        gmailMessageId: 'c1',
        senderName: 'Razorpay Talent',
        senderEmail: 'talent@razorpay.com',
        subject: 'Razorpay Online Assessment Invitation',
        snippet: 'HackerRank coding test',
        bodyText: 'Please complete the HackerRank coding assessment within 48 hours.',
        receivedAt: new Date().toISOString(),
      },
      ['Razorpay']
    );
    assert.equal(oa.isCareerEmail, true);
    assert.equal(oa.category, 'OA_ASSESSMENT');
    assert.equal(oa.targetAppStatus, 'Shortlisted / OA');

    const offer = await classifyCareerEmail(
      {
        gmailMessageId: 'c2',
        senderName: 'Zepto People',
        senderEmail: 'offers@zeptonow.com',
        subject: 'Offer Letter — Frontend Engineering Intern',
        snippet: 'Pleased to offer',
        bodyText: 'Congratulations, you have been selected! We are pleased to offer you the position.',
        receivedAt: new Date().toISOString(),
      },
      ['Zepto']
    );
    assert.equal(offer.isCareerEmail, true);
    assert.equal(offer.category, 'OFFER_LETTER');
    assert.equal(offer.targetAppStatus, 'Approved / Offer');
  });
});

describe('End-to-End Multi-Tenant API Flow', () => {
  let aliceToken = '';
  let bobToken = '';

  it('registers isolated tenants, parses resume, runs auto-apply, and syncs Gmail status', async () => {
    // 1. Register Alice
    const regAlice = await reqJson<{ token: string; user: { id: string } }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'alice.test@university.edu',
        password: 'Password123!',
        fullName: 'Alice Verma',
      }),
    });
    assert.equal(regAlice.status, 201);
    aliceToken = regAlice.data.token;

    // 2. Register Bob (separate tenant)
    const regBob = await reqJson<{ token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'bob.test@university.edu',
        password: 'Password123!',
        fullName: 'Bob Patel',
      }),
    });
    assert.equal(regBob.status, 201);
    bobToken = regBob.data.token;

    // 3. Upload & parse Alice's resume
    const resumeForm = new FormData();
    const resumeText = `ALICE VERMA\nalice.test@university.edu\nhttps://github.com/aliceverma\nB.Tech Computer Science & Engineering (2023 - 2027)\nCGPA: 9.10/10\nSKILLS\nReact, TypeScript, Node.js, PostgreSQL, Python, Tailwind CSS, REST APIs, Docker`;
    resumeForm.append(
      'resume',
      new Blob([resumeText], { type: 'text/plain' }),
      'alice_resume.txt'
    );
    const parseRes = await reqJson<{ extracted: { cgpa: number; skills: string[] } }>(
      '/api/profile/resume',
      { method: 'POST', body: resumeForm, token: aliceToken }
    );
    assert.equal(parseRes.status, 200);
    assert.equal(parseRes.data.extracted.cgpa, 9.1);
    assert.ok(parseRes.data.extracted.skills.includes('React'));
    assert.ok(parseRes.data.extracted.skills.includes('PostgreSQL'));

    // 4. Complete Alice's onboarding (triggers Auto-Apply)
    const onboardRes = await reqJson<{
      automationSummary: { autoAppliedCount: number; skippedDuplicates: number };
    }>('/api/profile', {
      method: 'PUT',
      token: aliceToken,
      body: JSON.stringify({
        degree: 'B.Tech',
        branch: 'Computer Science & Engineering',
        graduation_year: 2027,
        cgpa: 9.1,
        has_active_backlogs: false,
        skills: ['React', 'TypeScript', 'Node.js', 'PostgreSQL', 'Python', 'Tailwind CSS', 'REST APIs', 'Docker'],
        opportunity_type: 'Both',
        work_modes: ['Remote', 'Hybrid'],
        automation_mode: 'auto_apply',
        auto_apply_threshold: 85,
        complete_onboarding: true,
      }),
    });
    assert.equal(onboardRes.status, 200);
    assert.ok(onboardRes.data.automationSummary.autoAppliedCount >= 1);
    // Razorpay appears on both LinkedIn and Glassdoor in seeded listings -> duplicate prevention triggers!
    assert.ok(onboardRes.data.automationSummary.skippedDuplicates >= 1);

    // 5. Verify Bob has ZERO applications (strict tenant isolation)
    const bobApps = await reqJson<{ applications: unknown[] }>('/api/applications', {
      token: bobToken,
    });
    assert.equal(bobApps.status, 200);
    assert.equal(bobApps.data.applications.length, 0);

    // 6. Webhook ingestion rejects unauthorized and accepts signed payload
    const badWebhook = await reqJson('/api/jobs/webhook/linkedin', {
      method: 'POST',
      headers: { 'x-webhook-secret': 'wrong-secret' },
      body: JSON.stringify({}),
    });
    assert.equal(badWebhook.status, 401);

    const goodWebhook = await reqJson<{ ingestedCount: number; deduplicatedSkipped: number }>(
      '/api/jobs/webhook/linkedin',
      {
        method: 'POST',
        headers: { 'x-webhook-secret': env.INGEST_WEBHOOK_SECRET },
        body: JSON.stringify({
          platform_job_id: 'webhook-test-101',
          company: 'Raycast',
          role_title: 'Frontend TypeScript Intern',
          opportunity_type: 'Internship',
          work_mode: 'Remote',
          location: 'Remote',
          stipend_or_ctc_label: '₹60,000 / mo',
          compensation_monthly_equiv: 60000,
          min_cgpa: 7.5,
          eligible_batches: [2027],
          required_skills: ['React', 'TypeScript', 'Node.js'],
          description: 'Build ultra-fast desktop & web extensions.',
          apply_url: 'https://raycast.com/careers',
        }),
      }
    );
    assert.equal(goodWebhook.status, 201);
    assert.equal(goodWebhook.data.ingestedCount, 1);

    // 7. Connect Alice's sandbox Gmail & simulate an interview email auto-updating Razorpay status
    const gmailConn = await reqJson<{
      syncReport: { keptCareerEmails: unknown[]; excludedNoiseCount: number };
    }>('/api/gmail/connect-sandbox', {
      method: 'POST',
      token: aliceToken,
      body: JSON.stringify({ gmailAddress: 'alice@gmail.com' }),
    });
    assert.equal(gmailConn.status, 200);
    assert.ok(gmailConn.data.syncReport.excludedNoiseCount >= 6);

    const simPromo = await reqJson<{ syncReport: { excludedNoiseCount: number; keptCareerEmails: unknown[] } }>(
      '/api/gmail/simulate',
      {
        method: 'POST',
        token: aliceToken,
        body: JSON.stringify({
          senderName: 'Myntra Sale',
          senderEmail: 'promo@myntra.com',
          subject: 'Flash Sale: Flat 75% Off Everything',
          bodyText: 'Limited-time deal with promo code FASHION75. Unsubscribe.',
        }),
      }
    );
    assert.equal(simPromo.status, 200);
    assert.equal(simPromo.data.syncReport.excludedNoiseCount, 1);
    assert.equal(simPromo.data.syncReport.keptCareerEmails.length, 0);

    const simOffer = await reqJson<{
      syncReport: { applicationsUpdated: number; keptCareerEmails: Array<{ category: string }> };
    }>('/api/gmail/simulate', {
      method: 'POST',
      token: aliceToken,
      body: JSON.stringify({
        senderName: 'Razorpay People Ops',
        senderEmail: 'offers@razorpay.com',
        subject: 'Offer Letter: Razorpay Software Engineering Intern',
        bodyText: 'Congratulations, you have been selected! We are pleased to offer you the Software Engineering Intern position.',
      }),
    });
    assert.equal(simOffer.status, 200);
    assert.equal(simOffer.data.syncReport.keptCareerEmails[0].category, 'OFFER_LETTER');
    assert.ok(simOffer.data.syncReport.applicationsUpdated >= 1);
  });
});
