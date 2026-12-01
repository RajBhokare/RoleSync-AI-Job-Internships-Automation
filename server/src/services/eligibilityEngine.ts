import type { EligibilityBadge, EligibilityBreakdown, JobListing, UserProfile } from '../types/domain.js';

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

export function evaluateEligibility(
  job: JobListing,
  profile: UserProfile
): EligibilityBreakdown {
  const userSkillsSet = new Set((profile.skills || []).map(normalizeSkill));

  const required = job.required_skills || [];
  const preferred = job.preferred_skills || [];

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

  let preferredMatchedCount = 0;
  for (const skill of preferred) {
    const norm = normalizeSkill(skill);
    if (userSkillsSet.has(norm)) {
      preferredMatchedCount += 1;
      if (!matchedSkills.includes(skill)) matchedSkills.push(skill);
    }
  }

  const userCgpa = Number(profile.cgpa || 0);
  const jobMinCgpa = Number(job.min_cgpa || 0);
  const cgpaPassed = jobMinCgpa <= 0 || userCgpa >= jobMinCgpa;

  const backlogPassed = !(job.no_active_backlogs_required && profile.has_active_backlogs);

  const eligibleBatches = (job.eligible_batches || []).map(Number);
  const batchMatched =
    eligibleBatches.length === 0 || eligibleBatches.includes(Number(profile.graduation_year));

  const opportunityTypeMatched =
    profile.opportunity_type === 'Both' || profile.opportunity_type === job.opportunity_type;

  const userWorkModes = new Set((profile.work_modes || []).map((w) => w.toLowerCase()));
  const workModeMatched =
    userWorkModes.size === 0 || userWorkModes.has(job.work_mode.toLowerCase());

  const userCities = (profile.preferred_cities || []).map((c) => c.toLowerCase());
  const jobLocLower = job.location.toLowerCase();
  const cityAligned =
    job.work_mode === 'Remote' ||
    userCities.length === 0 ||
    userCities.some((c) => jobLocLower.includes(c) || c.includes('remote'));

  const targetRoles = (profile.target_roles || []).map((r) => r.toLowerCase());
  const roleLower = job.role_title.toLowerCase();
  const roleAligned =
    targetRoles.length === 0 ||
    targetRoles.some((target) => {
      const words = target.split(/\s+/).filter((w) => w.length > 2);
      return words.some((w) => roleLower.includes(w));
    });

  let compensationMatched = true;
  if (job.opportunity_type === 'Internship' && profile.min_stipend_monthly > 0) {
    compensationMatched = job.compensation_monthly_equiv >= profile.min_stipend_monthly;
  } else if (job.opportunity_type === 'Full-Time' && profile.min_ctc_annual > 0) {
    compensationMatched = job.compensation_annual_equiv >= profile.min_ctc_annual;
  }

  // Weighted 0–100 score calculation
  const reqRatio = required.length > 0 ? matchedSkills.filter((s) => required.includes(s)).length / required.length : 1;
  const prefRatio = preferred.length > 0 ? preferredMatchedCount / preferred.length : 1;
  const skillsScore = reqRatio * 42 + prefRatio * 8; // max 50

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
  const matchScore = isEligible ? Math.min(100, Math.max(0, rawScore)) : Math.min(64, Math.max(10, rawScore));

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

  if (workModeMatched) {
    badges.push({
      label: job.work_mode === 'Remote' ? 'Remote Match' : `${job.work_mode} Match`,
      tone: 'indigo',
    });
    reasons.push(`Work mode (${job.work_mode}) matches your preference.`);
  } else {
    reasons.push(`Work mode (${job.work_mode}) is outside your selected preferences.`);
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
    badges.push({ label: `${job.opportunity_type} Only`, tone: 'amber' });
    reasons.push(`Opportunity type (${job.opportunity_type}) differs from your preference (${profile.opportunity_type}).`);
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
    reasons.push(`Compensation (${job.stipend_or_ctc_label}) is below your target threshold.`);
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
