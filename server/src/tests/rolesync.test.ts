import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { db } from '../db/client.js';
import { analyzeAtsKeywords } from '../services/atsAnalyzer.js';
import { classifyCareerEmail } from '../services/emailClassifierService.js';
import { evaluateEligibility } from '../services/eligibilityEngine.js';
import { isTechRelevantListing } from '../services/ingestion/domainFilter.js';
import { runExpirationSweep } from '../services/ingestion/expirationSweeper.js';
import { mapJSearchItemToCandidates } from '../services/ingestion/globalJobsAdapter.js';
import { parseInternshalaHtml } from '../services/ingestion/internshalaAdapter.js';
import { jobIngestionOrchestrator } from '../services/ingestion/jobIngestionOrchestrator.js';
import { mapUnstopItemToCandidate } from '../services/ingestion/unstopAdapter.js';
import { upsertJobListing } from '../services/ingestion/upsertJobListing.js';
import { normalizeApplyUrl, verifyAndNormalizeApplyUrl } from '../services/ingestion/urlVerifier.js';
import type { JobListing, UserProfile } from '../types/domain.js';
import { normalizeCompany, normalizeRole } from '../utils/crypto.js';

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
  env.ENABLE_LIVE_WEB_ADAPTERS = false;
  await db.init({ memory: true });
  await jobIngestionOrchestrator.ensureInitialListings();

  const future1 = new Date(Date.now() + 8 * 86_400_000).toISOString();
  const future2 = new Date(Date.now() + 48 * 3_600_000).toISOString();

  await upsertJobListing({
    platform: 'linkedin',
    external_id: 'fix-li-1',
    apply_url: 'https://razorpay.com/jobs/software-intern',
    verified_apply_url: 'https://razorpay.com/jobs/software-intern',
    link_verified_at: new Date().toISOString(),
    title: 'Software Engineering Intern (Full Stack)',
    company_name: 'Razorpay',
    opportunity_type: 'internship',
    work_mode: 'hybrid',
    locations: ['Bengaluru'],
    compensation: '₹45,000/month',
    compensation_monthly_equiv: 45000,
    required_skills: ['React', 'TypeScript', 'Node.js', 'PostgreSQL'],
    min_cgpa: 7.5,
    eligible_batches: ['2026', '2027'],
    description_snippet: 'Build React & TypeScript payment tools with Redis caching.',
    posted_at: new Date().toISOString(),
    expires_at: future2,
  });

  await upsertJobListing({
    platform: 'unstop',
    external_id: 'fix-un-2',
    apply_url: 'https://unstop.com/internships/backend-intern-postman-9001',
    verified_apply_url: 'https://unstop.com/internships/backend-intern-postman-9001',
    link_verified_at: new Date().toISOString(),
    title: 'Backend Platform Intern',
    company_name: 'Postman',
    opportunity_type: 'internship',
    work_mode: 'remote',
    locations: ['Remote'],
    compensation: '₹50,000/month',
    compensation_monthly_equiv: 50000,
    required_skills: ['Node.js', 'TypeScript', 'PostgreSQL', 'REST APIs'],
    min_cgpa: 7.0,
    eligible_batches: ['2026', '2027'],
    description_snippet: 'Architect distributed API workers and Kubernetes pipelines.',
    posted_at: new Date().toISOString(),
    expires_at: future1,
  });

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

describe('URL Normalization, Reachability & Domain Filter', () => {
  it('normalizes relative Unstop/Internshala URLs, strips tracking params, and rejects insecure/mock URLs', () => {
    assert.equal(
      normalizeApplyUrl('/internships/software-dev-123?utm_source=api&ref=home', 'unstop'),
      'https://unstop.com/internships/software-dev-123'
    );
    assert.equal(
      normalizeApplyUrl('/internship/detail/react-dev-456?utm_medium=web', 'internshala'),
      'https://internshala.com/internship/detail/react-dev-456'
    );
    assert.equal(normalizeApplyUrl('http://insecure.com/job', 'linkedin'), null);
    assert.equal(normalizeApplyUrl('https://example.com/job/1', 'indeed'), null);
    assert.equal(normalizeApplyUrl('https://jobs.com/mock-listing', 'indeed'), null);
  });

  it('rejects 404/403 and closed-listing pages during live HTTP verification', async () => {
    const okFetch: typeof fetch = async () =>
      new Response('<html><body><h1>Software Intern</h1>Apply now</body></html>', { status: 200 });
    const okResult = await verifyAndNormalizeApplyUrl(
      'https://remotive.com/remote-jobs/software-dev/swe-1?utm_source=api',
      'remotive',
      okFetch
    );
    assert.ok(okResult);
    assert.equal(okResult.verifiedUrl, 'https://remotive.com/remote-jobs/software-dev/swe-1');

    const err404Fetch: typeof fetch = async () => new Response('Not found', { status: 404 });
    assert.equal(
      await verifyAndNormalizeApplyUrl('https://remotive.com/dead', 'remotive', err404Fetch),
      null
    );

    const err403Fetch: typeof fetch = async () => new Response('Forbidden', { status: 403 });
    assert.equal(
      await verifyAndNormalizeApplyUrl('https://himalayas.app/blocked', 'himalayas', err403Fetch),
      null
    );

    const closedHtmlFetch: typeof fetch = async () =>
      new Response('<html><body>Sorry, this opportunity has expired and is no longer accepting applications.</body></html>', {
        status: 200,
      });
    assert.equal(
      await verifyAndNormalizeApplyUrl('https://unstop.com/internships/closed-1', 'unstop', closedHtmlFetch),
      null
    );
  });

  it('excludes non-technical roles while keeping tech/engineering and user-targeted domains', () => {
    assert.equal(
      isTechRelevantListing({
        title: 'Quality And Patient Safety Officer',
        description: 'Visiting hospitals and providing NABH training',
        skills: [],
      }),
      false
    );
    assert.equal(
      isTechRelevantListing({
        title: 'Director, LATAM Institutional Sales',
        description: 'Institutional sales across Mexico',
        skills: [],
      }),
      false
    );
    assert.equal(
      isTechRelevantListing({
        title: 'Full Stack Software Engineer Intern',
        description: 'React, TypeScript, Node.js, PostgreSQL',
        skills: ['React', 'TypeScript'],
      }),
      true
    );
    assert.equal(
      isTechRelevantListing({
        title: 'Logistics Operations Analyst',
        skills: [],
        userTargetDomains: ['Logistics Operations'],
      }),
      true
    );
  });
});

describe('RoleSync Adapters, Deduplication & Expiration Sweeper', () => {
  it('maps JSearch, Unstop, and Internshala payloads and discards non-tech or expired items', () => {
    const futureIso = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const pastIso = new Date(Date.now() - 86_400_000).toISOString();

    const jsLive = mapJSearchItemToCandidates({
      job_id: 'js-1',
      employer_name: 'Datadog',
      job_publisher: 'LinkedIn',
      job_title: 'Software Engineer Intern',
      job_apply_link: 'https://linkedin.com/jobs/1',
      job_is_remote: true,
      job_description: 'Work with TypeScript, React, and Docker.',
      job_posted_at_datetime_utc: new Date().toISOString(),
      job_offer_expiration_datetime_utc: futureIso,
    });
    assert.equal(jsLive.length, 1);
    assert.equal(jsLive[0].platform, 'linkedin');

    const jsExpired = mapJSearchItemToCandidates({
      job_id: 'js-old',
      employer_name: 'OldCorp',
      job_publisher: 'Indeed',
      job_title: 'Software Intern',
      job_apply_link: 'https://indeed.com/old',
      job_offer_expiration_datetime_utc: pastIso,
    });
    assert.equal(jsExpired.length, 0);

    const unstopOpen = mapUnstopItemToCandidate(
      {
        id: 1001,
        title: 'Backend Engineering Intern',
        status: 'LIVE',
        regn_open: 1,
        organisation: { name: 'Razorpay' },
        public_url: 'internships/backend-1001',
        regnRequirements: { end_regn_dt: futureIso },
        jobDetail: { type: 'wfh', min_salary: 30000, max_salary: 40000, pay_in: 'monthly' },
        required_skills: [{ skill_name: 'Node.js' }, { skill_name: 'PostgreSQL' }],
      },
      'internship'
    );
    assert.ok(unstopOpen);
    assert.equal(unstopOpen.apply_url, 'https://unstop.com/internships/backend-1001');

    const sampleInternshalaHtml = `
      <div class="individual_internship" internshipId="887766">
        <a class="job-title-href" href="/internship/detail/react-dev-887766">React Developer</a>
        <p class="company-name">Acme Tech</p>
        <div class="locations"><span><a>Bengaluru</a> (Hybrid)</span></div>
        <span class="stipend">₹ 20,000 /month</span>
        <div class="about_job"><div class="text">Build React and TypeScript interfaces.</div></div>
        <div class="job_skill">React</div><div class="job_skill">TypeScript</div>
        <div class="status-success"><span>Today</span></div>
      </div>`;
    const isParsed = parseInternshalaHtml(sampleInternshalaHtml, 'internship');
    assert.equal(isParsed.length, 1);
    assert.equal(isParsed[0].apply_url, 'https://internshala.com/internship/detail/react-dev-887766');
  });

  it('rejects unverified URLs on upsert, deduplicates multi-platform jobs, and sweeps expired jobs', async () => {
    const expSoon = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const expLater = new Date(Date.now() + 10 * 86_400_000).toISOString();

    const unverifiedRes = await upsertJobListing({
      platform: 'linkedin',
      external_id: 'no-verify-1',
      apply_url: 'https://linkedin.com/jobs/unverified',
      title: 'Unverified Job',
      company_name: 'NoVerify',
      opportunity_type: 'internship',
      work_mode: 'remote',
      locations: ['Remote'],
      compensation: '₹30,000/month',
      required_skills: ['React'],
      description_snippet: 'Should not insert without verified_apply_url.',
      posted_at: new Date().toISOString(),
      expires_at: expSoon,
    });
    assert.equal(unverifiedRes.skippedUnverified, true);
    assert.equal(unverifiedRes.inserted, false);

    const first = await upsertJobListing({
      platform: 'linkedin',
      external_id: 'dedupe-li-1',
      apply_url: 'https://linkedin.com/jobs/dedupe-1',
      verified_apply_url: 'https://linkedin.com/jobs/dedupe-1',
      link_verified_at: new Date().toISOString(),
      title: 'Cloud Infrastructure Intern',
      company_name: 'CloudMatrix',
      opportunity_type: 'internship',
      work_mode: 'remote',
      locations: ['Remote'],
      compensation: '₹40,000/month',
      required_skills: ['Docker', 'TypeScript'],
      description_snippet: 'Cloud infra intern.',
      posted_at: new Date().toISOString(),
      expires_at: expSoon,
    });
    assert.equal(first.inserted, true);

    const second = await upsertJobListing({
      platform: 'indeed',
      external_id: 'dedupe-ind-1',
      apply_url: 'https://indeed.com/viewjob?jk=dedupe-1',
      verified_apply_url: 'https://indeed.com/viewjob?jk=dedupe-1',
      link_verified_at: new Date().toISOString(),
      title: 'Cloud Infrastructure Intern',
      company_name: 'CloudMatrix Pvt Ltd',
      opportunity_type: 'internship',
      work_mode: 'remote',
      locations: ['Remote'],
      compensation: '₹40,000/month',
      required_skills: ['Kubernetes'],
      description_snippet: 'Cloud infra intern.',
      posted_at: new Date().toISOString(),
      expires_at: expLater,
    });
    assert.equal(second.inserted, false);
    assert.equal(second.mergedSource, true);
    assert.equal(second.job?.sources.length, 2);

    await db.query(
      `UPDATE public.job_listings SET expires_at = NOW() - INTERVAL '1 hour' WHERE id = $1`,
      [first.job!.id]
    );
    const swept = await runExpirationSweep(true);
    assert.ok(swept >= 1);
  });
});

describe('RoleSync Eligibility, Honest ATS Diff & Career Email Deadline Extraction', () => {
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
    resume_text: 'Built REST APIs with React, TypeScript, Node.js, and PostgreSQL.',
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
    dedupe_hash: 'hash-1',
    title: 'Full Stack Intern',
    company_name: 'Stripe',
    company_logo: null,
    company_normalized: 'stripe',
    role_normalized: 'fullstackintern',
    company_domain: 'stripe.com',
    company_logo_color: '#6366f1',
    opportunity_type: 'internship',
    work_mode: 'remote',
    locations: ['Remote'],
    compensation: '₹50,000/month',
    compensation_monthly_equiv: 50000,
    compensation_annual_equiv: 600000,
    required_skills: ['React', 'TypeScript', 'Node.js', 'PostgreSQL'],
    min_cgpa: 7.5,
    no_active_backlogs_required: true,
    eligible_batches: ['2026', '2027'],
    sources: [
      {
        platform: 'linkedin',
        external_id: 'test-1',
        apply_url: 'https://stripe.com/jobs/1',
        posted_at: new Date().toISOString(),
      },
    ],
    primary_platform: 'linkedin',
    verified_apply_url: 'https://stripe.com/jobs/1',
    link_verified_at: new Date().toISOString(),
    is_mock: false,
    description_snippet: 'Build financial systems with Docker and Redis.',
    posted_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    is_active: true,
    created_at: new Date().toISOString(),
  };

  it('evaluates eligibility and computes honest ATS keyword diffs without fabrication', () => {
    const res = evaluateEligibility(baseJob, baseProfile);
    assert.equal(res.isEligible, true);
    assert.equal(res.matchScore, 100);
    assert.ok(res.badges.some((b) => b.label === '100% Eligible'));

    const lowCgpaRes = evaluateEligibility({ ...baseJob, min_cgpa: 8.8 }, baseProfile);
    assert.equal(lowCgpaRes.isEligible, false);
    assert.equal(lowCgpaRes.eligibilityStatus, 'ineligible');
    assert.ok(lowCgpaRes.matchScore <= 64);

    // Watchlist boost (+8) & canonical skill synonyms + corporate/role normalization
    const watchRes = evaluateEligibility(
      { ...baseJob, required_skills: ['React', 'Docker'] },
      { ...baseProfile, watchlist_companies: ['Stripe'] }
    );
    assert.equal(watchRes.watchlistBoosted, true);
    assert.ok((watchRes.compositePriorityScore ?? 0) > 50);
    assert.equal(normalizeCompany('Stripe Solutions Pvt Ltd'), 'stripe');
    assert.equal(normalizeRole('SDE Intern'), 'softwaredevelopmentengineerintern');

    const ats = analyzeAtsKeywords(baseJob, baseProfile);
    assert.ok(ats.matchedKeywords.includes('React'));
    assert.ok(ats.missingKeywords.includes('Docker'));
    assert.ok(ats.missingKeywords.includes('Redis'));
  });

  it('excludes OTP/promo noise and extracts OA deadlines and explicit calendar dates', async () => {
    const promo = await classifyCareerEmail(
      {
        gmailMessageId: 'n1',
        senderName: 'Flipkart',
        senderEmail: 'offers@flipkart.com',
        subject: 'Flash Sale: Flat 60% OFF!',
        snippet: 'Deal',
        bodyText: 'Use promo code SAVE60.',
        receivedAt: new Date().toISOString(),
      },
      ['Razorpay']
    );
    assert.equal(promo.isCareerEmail, false);

    const oa = await classifyCareerEmail(
      {
        gmailMessageId: 'c1',
        senderName: 'Razorpay Talent',
        senderEmail: 'talent@razorpay.com',
        subject: 'Razorpay Online Assessment Invitation',
        snippet: 'HackerRank coding test',
        bodyText:
          'Please complete the HackerRank coding assessment within 48 hours at https://www.hackerrank.com/tests/rzp-oa.',
        receivedAt: new Date().toISOString(),
      },
      ['Razorpay']
    );
    assert.equal(oa.isCareerEmail, true);
    assert.equal(oa.category, 'OA_ASSESSMENT');
    assert.ok(oa.extractedDeadline);
    assert.equal(oa.actionLink, 'https://www.hackerrank.com/tests/rzp-oa');

    const explicitCal = await classifyCareerEmail(
      {
        gmailMessageId: 'c2',
        senderName: 'Stripe Talent',
        senderEmail: 'talent@stripe.com',
        subject: 'Stripe Online Assessment',
        snippet: 'Complete test',
        bodyText:
          'Please finish your Codility coding test before Dec 12, 11:59 PM.',
        receivedAt: new Date('2026-12-01T10:00:00Z').toISOString(),
      },
      ['Stripe']
    );
    assert.equal(explicitCal.isCareerEmail, true);
    assert.ok(explicitCal.extractedDeadline);
    assert.ok(explicitCal.deadlineLabel?.includes('Dec 12'));
  });
});

describe('End-to-End Multi-Tenant API, Q&A Vault, Deadlines, Analytics & Live Feed', () => {
  let aliceToken = '';
  let bobToken = '';

  it('enforces isolation, Q&A Vault payload injection, deadline tracking, analytics, and mark-expired', async () => {
    const regAlice = await reqJson<{ token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'alice.test@university.edu',
        password: 'Password123!',
        fullName: 'Alice Verma',
      }),
    });
    assert.equal(regAlice.status, 201);
    aliceToken = regAlice.data.token;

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

    // Q&A Vault pre-seeds defaults and accepts custom entries
    const qaList = await reqJson<{ entries: Array<{ id: string; question_key: string }> }>(
      '/api/qa-vault',
      { token: aliceToken }
    );
    assert.equal(qaList.status, 200);
    assert.ok(qaList.data.entries.length >= 5);

    const customQa = await reqJson<{ entry: { id: string } }>('/api/qa-vault', {
      method: 'POST',
      token: aliceToken,
      body: JSON.stringify({
        question_key: 'visa_status',
        question_variants: ['Work Authorization'],
        answer_text: 'Authorized to work in India without sponsorship.',
        category: 'work_auth',
      }),
    });
    assert.equal(customQa.status, 201);

    const onboardRes = await reqJson<{
      automationSummary: { autoAppliedCount: number };
    }>('/api/profile', {
      method: 'PUT',
      token: aliceToken,
      body: JSON.stringify({
        degree: 'B.Tech',
        branch: 'Computer Science & Engineering',
        graduation_year: 2027,
        cgpa: 9.1,
        has_active_backlogs: false,
        skills: ['React', 'TypeScript', 'Node.js', 'PostgreSQL', 'REST APIs'],
        opportunity_type: 'Both',
        work_modes: ['Remote', 'Hybrid'],
        automation_mode: 'auto_apply',
        auto_apply_threshold: 85,
        complete_onboarding: true,
      }),
    });
    assert.equal(onboardRes.status, 200);
    assert.ok(onboardRes.data.automationSummary.autoAppliedCount >= 1);

    // Bob remains strictly isolated
    const bobApps = await reqJson<{ applications: unknown[] }>('/api/applications', {
      token: bobToken,
    });
    assert.equal(bobApps.data.applications.length, 0);

    // /api/jobs/live returns ONLY https verified, non-mock, active jobs with ATS analysis
    const liveFeed = await reqJson<{
      jobs: Array<{
        id: string;
        verified_apply_url: string;
        is_active: boolean;
        atsAnalysis?: { matchedKeywords: string[]; missingKeywords: string[] };
      }>;
      totalCount: number;
    }>('/api/jobs/live', { token: aliceToken });
    assert.equal(liveFeed.status, 200);
    assert.ok(liveFeed.data.totalCount >= 2);
    for (const j of liveFeed.data.jobs) {
      assert.ok(j.verified_apply_url.startsWith('https://'));
      assert.equal(j.is_active, true);
      assert.ok(j.atsAnalysis);
    }

    // Preview payload includes injected Q&A Vault answers, tailored bullets, interview prep & outreach draft
    const preview = await reqJson<{
      payload: { qaAnswers: Record<string, string> };
      outreachDraft: string;
      tailoredBullets: string[];
      interviewPrep: { focusTopics: string[]; technicalQuestions: string[] };
    }>(`/api/applications/preview-payload/${liveFeed.data.jobs[0].id}`, { token: aliceToken });
    assert.equal(preview.status, 200);
    assert.ok(Object.keys(preview.data.payload.qaAnswers).length >= 5);
    assert.ok(preview.data.outreachDraft.length > 20);
    assert.ok(preview.data.tailoredBullets.length >= 1);
    assert.ok(preview.data.interviewPrep.focusTopics.length >= 2);

    // Watchlist toggle + Focus Top 10 filtering
    const watchPut = await reqJson<{ watchlist_companies: string[] }>('/api/profile/watchlist', {
      method: 'PUT',
      token: aliceToken,
      body: JSON.stringify({ watchlist_companies: ['Postman'] }),
    });
    assert.equal(watchPut.status, 200);
    assert.ok(watchPut.data.watchlist_companies.includes('Postman'));

    const top10Res = await reqJson<{ jobs: Array<{ id: string }> }>(
      '/api/jobs/live?focusTop10=true&watchlistOnly=true',
      { token: aliceToken }
    );
    assert.equal(top10Res.status, 200);
    assert.ok(top10Res.data.jobs.length <= 10);

    // Report Dead Link hides the listing immediately via POST /api/jobs/:id/mark-expired
    const targetId = liveFeed.data.jobs[0].id;
    const markRes = await reqJson<{ markedExpired: boolean }>(`/api/jobs/${targetId}/mark-expired`, {
      method: 'POST',
      token: aliceToken,
    });
    assert.equal(markRes.status, 200);
    assert.equal(markRes.data.markedExpired, true);

    const afterFeed = await reqJson<{ jobs: Array<{ id: string }> }>('/api/jobs/live', {
      token: aliceToken,
    });
    assert.equal(
      afterFeed.data.jobs.some((j) => j.id === targetId),
      false
    );

    // Webhook ingestion works with valid signature and skip_http_verify in offline test
    const goodWebhook = await reqJson<{ ingestedCount: number }>(
      '/api/jobs/webhook/linkedin',
      {
        method: 'POST',
        headers: { 'x-rolesync-signature': env.INGEST_WEBHOOK_SECRET },
        body: JSON.stringify({
          external_id: 'webhook-test-101',
          company_name: 'Raycast',
          title: 'Frontend TypeScript Intern',
          opportunity_type: 'internship',
          work_mode: 'remote',
          locations: ['Remote'],
          compensation: '₹60,000/month',
          compensation_monthly_equiv: 60000,
          min_cgpa: 7.5,
          eligible_batches: ['2027'],
          required_skills: ['React', 'TypeScript', 'Node.js'],
          description_snippet: 'Build ultra-fast desktop & web extensions with GraphQL.',
          apply_url: 'https://raycast.com/careers',
          skip_http_verify: true,
        }),
      }
    );
    assert.equal(goodWebhook.status, 201);
    assert.equal(goodWebhook.data.ingestedCount, 1);

    // Gmail sandbox connect + Interview Invite increments interview_round + urgent deadlines endpoint
    await reqJson('/api/gmail/connect-sandbox', {
      method: 'POST',
      token: aliceToken,
      body: JSON.stringify({ gmailAddress: 'alice@gmail.com' }),
    });
    const simInterview = await reqJson<{
      syncReport: { applicationsUpdated: number; keptCareerEmails: Array<{ category: string }> };
    }>('/api/gmail/simulate', {
      method: 'POST',
      token: aliceToken,
      body: JSON.stringify({
        senderName: 'Postman Recruiting',
        senderEmail: 'talent@postman.com',
        subject: 'Interview Invitation: Postman Backend Platform Intern',
        bodyText:
          'We invite you to schedule your technical interview within 24 hours at https://calendly.com/postman-round1.',
      }),
    });
    assert.equal(simInterview.status, 200);
    assert.equal(simInterview.data.syncReport.keptCareerEmails[0].category, 'INTERVIEW_INVITE');
    assert.ok(simInterview.data.syncReport.applicationsUpdated >= 1);

    const deadlinesRes = await reqJson<{ deadlines: Array<{ action_link: string | null }> }>(
      '/api/gmail/urgent-deadlines',
      { token: aliceToken }
    );
    assert.equal(deadlinesRes.status, 200);
    assert.ok(deadlinesRes.data.deadlines.length >= 1);

    // Analytics endpoint returns conversion funnel, platform breakdown, and blocking skills
    const analyticsRes = await reqJson<{
      funnel: Array<{ stage: string; count: number }>;
      platformBreakdown: Array<{ platform: string }>;
      topBlockingSkills: Array<{ skill: string }>;
    }>('/api/analytics', { token: aliceToken });
    assert.equal(analyticsRes.status, 200);
    assert.ok(analyticsRes.data.funnel.length >= 5);
    assert.ok(analyticsRes.data.platformBreakdown.length >= 1);

    // CSV export & Interview Prep Brief endpoint
    const appsList = await reqJson<{ applications: Array<{ id: string }> }>('/api/applications', {
      token: aliceToken,
    });
    const prepRes = await reqJson<{ brief: { technicalQuestions: string[] }; tailoredBullets: string[] }>(
      `/api/applications/${appsList.data.applications[0].id}/prep-brief`,
      { token: aliceToken }
    );
    assert.equal(prepRes.status, 200);
    assert.ok(prepRes.data.brief.technicalQuestions.length >= 2);

    const csvRes = await fetch(`${baseUrl}/api/applications/export.csv`, {
      headers: { Authorization: `Bearer ${aliceToken}` },
    });
    const csvText = await csvRes.text();
    assert.equal(csvRes.status, 200);
    assert.ok(csvText.startsWith('Company,Role,Platform'));
  });
});
