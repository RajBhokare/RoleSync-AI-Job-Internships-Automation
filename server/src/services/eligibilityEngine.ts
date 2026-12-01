import type {
  EligibilityBadge,
  EligibilityBreakdown,
  JobListing,
  UserProfile,
} from '../types/domain.js';

const SKILL_ALIASES: Record<string, string> = {
  js: 'javascript',
  ecmascript: 'javascript',
  ts: 'typescript',
  reactjs: 'react',
  'react.js': 'react',
  nextjs: 'next.js',
  nodejs: 'node.js',
  node: 'node.js',
  expressjs: 'express.js',
  express: 'express.js',
  postgres: 'postgresql',
  psql: 'postgresql',
  mongo: 'mongodb',
  tailwindcss: 'tailwind css',
  tailwind: 'tailwind css',
  k8s: 'kubernetes',
  ml: 'machine learning',
  ai: 'llms',
  'generative ai': 'llms',
  genai: 'llms',
  cpp: 'c++',
  golang: 'go',
  dsa: 'data structures & algorithms',
  rest: 'rest apis',
  restful: 'rest apis',
  'ui/ux design': 'ui/ux',
  ux: 'ui/ux',
};

export function normalizeSkill(skill: string): string {
  const cleaned = skill.trim().toLowerCase();
  return SKILL_ALIASES[cleaned] || cleaned;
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
  const userSkillsSet = new Set((profile.skills || []).map(normalizeSkill));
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
  const rawScore = Math.round(skillsScore + eligibilityScore + logisticsScore + alignmentScore);
  const matchScore = isEligible
    ? Math.min(100, Math.max(0, rawScore))
    : Math.min(64, Math.max(10, rawScore));

  const badges: EligibilityBadge[] = [];
  const reasons: string[] = [];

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
