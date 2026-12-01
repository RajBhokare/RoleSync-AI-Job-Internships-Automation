import type { AtsKeywordAnalysis, JobListing, UserProfile } from '../types/domain.js';
import { normalizeSkill } from './eligibilityEngine.js';

const TECH_KEYWORD_PATTERNS: Array<{ canonical: string; rx: RegExp }> = [
  { canonical: 'React', rx: /\breact(\.?js)?\b/i },
  { canonical: 'TypeScript', rx: /\btypescript\b/i },
  { canonical: 'JavaScript', rx: /\bjavascript\b/i },
  { canonical: 'Next.js', rx: /\bnext(\.?js)?\b/i },
  { canonical: 'Node.js', rx: /\bnode(\.?js)?\b/i },
  { canonical: 'Express.js', rx: /\bexpress(\.?js)?\b/i },
  { canonical: 'PostgreSQL', rx: /\bpostgres(ql)?\b/i },
  { canonical: 'MongoDB', rx: /\bmongodb\b/i },
  { canonical: 'Redis', rx: /\bredis\b/i },
  { canonical: 'Python', rx: /\bpython\b/i },
  { canonical: 'Java', rx: /\bjava\b(?!script)/i },
  { canonical: 'Go', rx: /\bgolang\b/i },
  { canonical: 'C++', rx: /\bc\+\+\b/i },
  { canonical: 'SQL', rx: /\bsql\b/i },
  { canonical: 'GraphQL', rx: /\bgraphql\b/i },
  { canonical: 'REST APIs', rx: /\brest(\s*apis?)?\b/i },
  { canonical: 'Docker', rx: /\bdocker\b/i },
  { canonical: 'Kubernetes', rx: /\bkubernetes\b|\bk8s\b/i },
  { canonical: 'AWS', rx: /\baws\b/i },
  { canonical: 'Tailwind CSS', rx: /\btailwind(\s*css)?\b/i },
  { canonical: 'Git', rx: /\bgit\b/i },
  { canonical: 'CI/CD', rx: /\bci\/cd\b/i },
  { canonical: 'Linux', rx: /\blinux\b/i },
  { canonical: 'FastAPI', rx: /\bfastapi\b/i },
  { canonical: 'Django', rx: /\bdjango\b/i },
  { canonical: 'Spring Boot', rx: /\bspring\s*boot\b/i },
  { canonical: 'Machine Learning', rx: /\bmachine learning\b/i },
  { canonical: 'LLMs', rx: /\bllms?\b|\bgenerative ai\b/i },
  { canonical: 'Figma', rx: /\bfigma\b/i },
  { canonical: 'System Design', rx: /\bsystem design\b/i },
];

/**
 * Honestly diffs keywords found in the job listing against the candidate's
 * uploaded resume text, projects, experience, and verified skills without fabricating skills.
 */
export function analyzeAtsKeywords(
  job: Pick<JobListing, 'title' | 'description_snippet' | 'required_skills'>,
  profile: Pick<UserProfile, 'skills' | 'resume_text' | 'projects' | 'experience'>
): AtsKeywordAnalysis {
  const jobText = `${job.title} ${job.description_snippet || ''}`;
  const candidateSkills = new Map<string, string>();
  for (const kw of job.required_skills || []) {
    candidateSkills.set(normalizeSkill(kw), kw);
  }
  for (const item of TECH_KEYWORD_PATTERNS) {
    if (item.rx.test(jobText)) {
      const key = normalizeSkill(item.canonical);
      if (!candidateSkills.has(key)) {
        candidateSkills.set(key, item.canonical);
      }
    }
  }

  const profileCorpus = [
    ...(profile.skills || []),
    profile.resume_text || '',
    ...(profile.projects || []).map((p) => `${p.name} ${p.description} ${(p.techStack || []).join(' ')}`),
    ...(profile.experience || []).map((e) => `${e.title} ${e.company} ${e.highlights}`),
  ]
    .join(' ')
    .toLowerCase();

  const normalizedProfileSkills = new Set((profile.skills || []).map(normalizeSkill));
  const matchedKeywords: string[] = [];
  const missingKeywords: string[] = [];

  for (const [normKey, displayLabel] of candidateSkills.entries()) {
    const inSkillList = normalizedProfileSkills.has(normKey);
    const inResumeCorpus =
      profileCorpus.includes(displayLabel.toLowerCase()) || profileCorpus.includes(normKey);

    if (inSkillList || inResumeCorpus) {
      matchedKeywords.push(displayLabel);
    } else {
      missingKeywords.push(displayLabel);
    }
  }

  const total = matchedKeywords.length + missingKeywords.length;
  const resumeMatchRatio = total > 0 ? Math.round((matchedKeywords.length / total) * 100) : 100;

  let honestSummary = 'Your resume covers all extracted technical keywords for this role.';
  if (total === 0) {
    honestSummary = 'General engineering posting; no explicit stack keywords required.';
  } else if (missingKeywords.length > 0) {
    honestSummary = `Matched ${matchedKeywords.length}/${total} extracted keywords honestly; missing ${missingKeywords.slice(0, 4).join(', ')}.`;
  } else {
    honestSummary = `Strong keyword alignment (${matchedKeywords.length}/${total}) verified against your resume & profile.`;
  }

  return {
    matchedKeywords,
    missingKeywords,
    resumeMatchRatio,
    honestSummary,
  };
}
