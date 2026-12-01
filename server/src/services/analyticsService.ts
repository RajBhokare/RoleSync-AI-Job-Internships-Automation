import { db } from '../db/client.js';
import type { Application, JobListing, PlatformSlug, UserProfile } from '../types/domain.js';
import { evaluateEligibility } from './eligibilityEngine.js';

function formatPlatform(slug: PlatformSlug | string): string {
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

export async function getUserAnalyticsSummary(userId: string) {
  const [profileRes, jobsRes, appsRes] = await Promise.all([
    db.query<UserProfile>(`SELECT * FROM public.user_profiles WHERE user_id = $1`, [userId]),
    db.query<JobListing>(
      `SELECT * FROM public.job_listings
       WHERE is_active = TRUE
         AND is_mock = FALSE
         AND expires_at > NOW()
         AND verified_apply_url LIKE 'https://%'`
    ),
    db.query<
      Application & {
        primary_platform: PlatformSlug;
        company_name: string;
      }
    >(
      `SELECT a.*, j.primary_platform, j.company_name
       FROM public.applications a
       JOIN public.job_listings j ON j.id = a.job_id
       WHERE a.user_id = $1 AND a.status <> 'Dismissed'`,
      [userId]
    ),
  ]);

  const profile = profileRes.rows[0];
  const apps = appsRes.rows;
  const activeJobs = jobsRes.rows;

  let eligibleJobsCount = 0;
  let nearMatchJobsCount = 0;

  const skillGapMap = new Map<
    string,
    {
      skill: string;
      rejectedMentions: number;
      nearMatchMentions: number;
      companies: Set<string>;
    }
  >();

  const recordMissingSkill = (skill: string, company: string, kind: 'rejected' | 'near') => {
    const clean = skill.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    const existing = skillGapMap.get(key) || {
      skill: clean,
      rejectedMentions: 0,
      nearMatchMentions: 0,
      companies: new Set<string>(),
    };
    if (kind === 'rejected') existing.rejectedMentions += 1;
    else existing.nearMatchMentions += 1;
    existing.companies.add(company);
    skillGapMap.set(key, existing);
  };

  for (const job of activeJobs) {
    if (!profile) continue;
    const evalRes = evaluateEligibility(job, profile);
    if (evalRes.isEligible) eligibleJobsCount += 1;
    if (evalRes.matchScore >= 55 && evalRes.matchScore <= 84 && evalRes.missingSkills.length > 0) {
      nearMatchJobsCount += 1;
      for (const skill of evalRes.missingSkills) {
        recordMissingSkill(skill, job.company_name, 'near');
      }
    }
  }

  for (const app of apps) {
    if (app.status === 'Rejected') {
      const missing = app.eligibility_breakdown?.missingSkills || [];
      for (const skill of missing) {
        recordMissingSkill(skill, app.company_name, 'rejected');
      }
    }
  }

  const submittedCount = apps.filter((a) =>
    ['Submitted', 'Shortlisted / OA', 'Approved / Offer', 'Rejected'].includes(a.status)
  ).length;
  const oaCount = apps.filter(
    (a) => a.status === 'Shortlisted / OA' && (a.interview_round || 0) === 0
  ).length;
  const interviewCount = apps.filter(
    (a) =>
      (a.status === 'Shortlisted / OA' && (a.interview_round || 0) > 0) ||
      a.status === 'Approved / Offer'
  ).length;
  const offerCount = apps.filter((a) => a.status === 'Approved / Offer').length;
  const rejectedCount = apps.filter((a) => a.status === 'Rejected').length;
  const shortlistedTotal = apps.filter((a) =>
    ['Shortlisted / OA', 'Approved / Offer'].includes(a.status)
  ).length;

  const platformBuckets = new Map<
    string,
    {
      platform: string;
      total: number;
      submitted: number;
      shortlisted: number;
      offers: number;
      rejected: number;
    }
  >();

  for (const app of apps) {
    const label = formatPlatform(app.primary_platform);
    const bucket = platformBuckets.get(label) || {
      platform: label,
      total: 0,
      submitted: 0,
      shortlisted: 0,
      offers: 0,
      rejected: 0,
    };
    bucket.total += 1;
    if (['Submitted', 'Shortlisted / OA', 'Approved / Offer', 'Rejected'].includes(app.status)) {
      bucket.submitted += 1;
    }
    if (['Shortlisted / OA', 'Approved / Offer'].includes(app.status)) {
      bucket.shortlisted += 1;
    }
    if (app.status === 'Approved / Offer') bucket.offers += 1;
    if (app.status === 'Rejected') bucket.rejected += 1;
    platformBuckets.set(label, bucket);
  }

  const platformBreakdown = Array.from(platformBuckets.values())
    .map((b) => ({
      ...b,
      responseRate: b.submitted > 0 ? Math.round((b.shortlisted / b.submitted) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const topBlockingSkills = Array.from(skillGapMap.values())
    .map((item) => ({
      skill: item.skill,
      blockedRolesCount: item.rejectedMentions * 2 + item.nearMatchMentions,
      rejectedMentions: item.rejectedMentions,
      nearMatchMentions: item.nearMatchMentions,
      sampleCompanies: Array.from(item.companies).slice(0, 4),
    }))
    .sort((a, b) => b.blockedRolesCount - a.blockedRolesCount)
    .slice(0, 5);

  return {
    funnel: [
      { stage: 'Discovered', count: activeJobs.length },
      { stage: 'Submitted', count: submittedCount },
      { stage: 'OA / Assessment', count: oaCount },
      { stage: 'Interview', count: interviewCount },
      { stage: 'Offer', count: offerCount },
      { stage: 'Rejected', count: rejectedCount },
    ],
    platformBreakdown,
    topBlockingSkills,
    totals: {
      activeLiveJobs: activeJobs.length,
      eligibleJobsCount,
      nearMatchJobsCount,
      responseRate: submittedCount > 0 ? Math.round((shortlistedTotal / submittedCount) * 100) : 0,
    },
  };
}
