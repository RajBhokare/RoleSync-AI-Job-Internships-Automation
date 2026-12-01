import type {
  EligibilityBadge,
  EligibilityBreakdown,
  JobListing,
  UserProfile,
} from '../types/domain.js';
import { normalizeCompany } from '../utils/crypto.js';
import { buildCanonicalSkillSet, canonicalizeSkill } from './skillTaxonomy.js';

export function normalizeSkill(skill: string): string {
  return canonicalizeSkill(skill);
}

function workModeDisplay(mode: JobListing['work_mode']): string {
  if (mode === 'remote') return 'Remote';
  if (mode === 'hybrid') return 'Hybrid';
  return 'On-Site';
}

export function evaluateEligibility(
  job: JobListing,
  profile: UserProfile
): EligibilityBreakdown {
  const userSkillsSet = buildCanonicalSkillSet(profile.skills || []);
  const required = job.required_skills || [];

  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];

  for (const skill of required) {
    const norm = normalizeSkill(skill);
    if (userSkillsSet.has(norm)) {
      matchedSkills.push(skill);
    } else {
      missingSkills.push(skill);
    }
  }

  const userCgpa = Number(profile.cgpa || 0);
  const jobMinCgpa = Number(job.min_cgpa || 0);
  const cgpaPassed = jobMinCgpa <= 0 || userCgpa >= jobMinCgpa;

  const backlogPassed = !(job.no_active_backlogs_required && profile.has_active_backlogs);

  const eligibleBatches = (job.eligible_batches || []).map(Number).filter((n) => !Number.isNaN(n));
  const batchMatched =
    eligibleBatches.length === 0 || eligibleBatches.includes(Number(profile.graduation_year));

  const profileOppNorm = profile.opportunity_type.toLowerCase().replace('-', '_');
  const opportunityTypeMatched =
    profile.opportunity_type === 'Both' || profileOppNorm === job.opportunity_type;

  const userWorkModes = new Set(
    (profile.work_modes || []).map((w) => w.toLowerCase().replace('-', ''))
  );
  const jobWorkModeNorm = job.work_mode.toLowerCase().replace('-', '');
  const workModeMatched = userWorkModes.size === 0 || userWorkModes.has(jobWorkModeNorm);

  const userCities = (profile.preferred_cities || []).map((c) => c.toLowerCase());
  const jobLocLower = (job.locations || []).join(' ').toLowerCase();
  const cityAligned =
    job.work_mode === 'remote' ||
    userCities.length === 0 ||
    userCities.some((c) => jobLocLower.includes(c) || c.includes('remote'));

  const targetRoles = (profile.target_roles || []).map((r) => r.toLowerCase());
  const roleLower = job.title.toLowerCase();
  const roleAligned =
    targetRoles.length === 0 ||
    targetRoles.some((target) => {
      const words = target.split(/\s+/).filter((w) => w.length > 2);
      return words.some((w) => roleLower.includes(w));
    });

  let compensationMatched = true;
  if (
    job.opportunity_type === 'internship' &&
    profile.min_stipend_monthly > 0 &&
    job.compensation_monthly_equiv > 0
  ) {
    compensationMatched = job.compensation_monthly_equiv >= profile.min_stipend_monthly;
  } else if (
    job.opportunity_type === 'full_time' &&
    profile.min_ctc_annual > 0 &&
    job.compensation_annual_equiv > 0
  ) {
    compensationMatched = job.compensation_annual_equiv >= profile.min_ctc_annual;
  }

  const reqRatio = required.length > 0 ? matchedSkills.length / required.length : 1;
  const skillsScore = reqRatio * 50; // max 50

  const eligibilityScore =
    (cgpaPassed ? 10 : 0) +
    (backlogPassed ? 5 : 0) +
    (batchMatched ? 5 : 0); // max 20

  const logisticsScore =
    (workModeMatched ? 10 : 0) +
    (cityAligned ? 5 : 0); // max 15

  const alignmentScore =
    (roleAligned ? 10 : 3) +
    (compensationMatched ? 5 : 0); // max 15

  const isEligible = cgpaPassed && backlogPassed && batchMatched && opportunityTypeMatched;
  const ageHours = Math.max(
    0,
    (Date.now() - new Date(job.posted_at || Date.now()).getTime()) / 3_600_000
  );
  const freshnessFactor = Math.exp(-ageHours / 48);

  const watchlistSet = new Set(
    (profile.watchlist_companies || []).map((c) => normalizeCompany(c)).filter(Boolean)
  );
  const jobCompanyNorm = normalizeCompany(job.company_name);
  const watchlistBoosted = Boolean(jobCompanyNorm && watchlistSet.has(jobCompanyNorm));

  const rawScore = Math.round(skillsScore + eligibilityScore + logisticsScore + alignmentScore);
  const baseMatch = isEligible
    ? Math.min(100, Math.max(0, rawScore))
    : Math.min(64, Math.max(10, rawScore));
  const matchScore = watchlistBoosted ? Math.min(100, baseMatch + 8) : baseMatch;

  const compositePriorityScore = Math.min(
    100,
    Math.round(
      reqRatio * 50 +
        (roleAligned ? 20 : 8) +
        freshnessFactor * 15 +
        (workModeMatched ? 8 : 0) +
        (cityAligned ? 4 : 0) +
        (compensationMatched ? 3 : 0) +
        (watchlistBoosted ? 8 : 0)
    )
  );

  const eligibilityStatus: 'eligible' | 'partial' | 'ineligible' = !isEligible
    ? 'ineligible'
    : workModeMatched && missingSkills.length <= 1
      ? 'eligible'
      : 'partial';

  const badges: EligibilityBadge[] = [];
  const reasons: string[] = [];

  if (watchlistBoosted) {
    badges.push({ label: 'Watchlist +8', tone: 'indigo' });
    reasons.push(`${job.company_name} is on your priority Company Watchlist (+8 score boost).`);
  }

  if (isEligible && missingSkills.length === 0) {
    badges.push({ label: '100% Eligible', tone: 'emerald' });
  } else if (isEligible) {
    badges.push({ label: 'Eligible', tone: 'emerald' });
  }

  if (batchMatched) {
    badges.push({ label: 'Batch Match', tone: 'indigo' });
    reasons.push(`Graduation batch ${profile.graduation_year} is eligible.`);
  } else {
    badges.push({ label: `Batch ${eligibleBatches.join('/')}`, tone: 'amber' });
    reasons.push(`Requires batch ${eligibleBatches.join(' or ')} (yours: ${profile.graduation_year}).`);
  }

  const modeLabel = workModeDisplay(job.work_mode);
  if (workModeMatched) {
    badges.push({
      label: job.work_mode === 'remote' ? 'Remote Match' : `${modeLabel} Match`,
      tone: 'indigo',
    });
    reasons.push(`Work mode (${modeLabel}) matches your preference.`);
  } else {
    reasons.push(`Work mode (${modeLabel}) is outside your selected preferences.`);
  }

  if (!cgpaPassed) {
    badges.push({ label: `Min CGPA ${jobMinCgpa}`, tone: 'rose' });
    reasons.push(`Requires minimum ${jobMinCgpa} CGPA (your profile: ${userCgpa}).`);
  } else if (jobMinCgpa > 0) {
    reasons.push(`CGPA ${userCgpa} meets cutoff (${jobMinCgpa}+).`);
  }

  if (!backlogPassed) {
    badges.push({ label: 'No Backlogs Req', tone: 'rose' });
    reasons.push('Role requires zero active backlogs.');
  }

  if (!opportunityTypeMatched) {
    badges.push({
      label: job.opportunity_type === 'internship' ? 'Internship Only' : 'Full-Time Only',
      tone: 'amber',
    });
    reasons.push(`Opportunity type differs from your preference (${profile.opportunity_type}).`);
  }

  for (const missing of missingSkills.slice(0, 2)) {
    badges.push({ label: `Missing: ${missing}`, tone: 'amber' });
  }
  if (missingSkills.length > 0) {
    reasons.push(`Missing skills: ${missingSkills.join(', ')}.`);
  } else {
    reasons.push(`All ${required.length} required skills matched.`);
  }

  if (!compensationMatched) {
    reasons.push(`Compensation (${job.compensation}) is below your target threshold.`);
  }

  return {
    matchScore,
    compositePriorityScore,
    eligibilityStatus,
    watchlistBoosted,
    isEligible,
    cgpaPassed,
    backlogPassed,
    batchMatched,
    opportunityTypeMatched,
    workModeMatched,
    compensationMatched,
    roleAligned,
    cityAligned,
    matchedSkills,
    missingSkills,
    badges,
    reasons,
  };
}
