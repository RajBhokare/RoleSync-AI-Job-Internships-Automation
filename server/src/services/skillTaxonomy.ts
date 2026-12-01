export const SKILL_SYNONYM_MAP: Record<string, string> = {
  js: 'javascript',
  ecmascript: 'javascript',
  ts: 'typescript',
  py: 'python',
  python3: 'python',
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
  aws: 'amazon web services',
  'amazon web services': 'amazon web services',
  'ui/ux design': 'ui/ux',
  ux: 'ui/ux',
};

export function canonicalizeSkill(skill: string): string {
  const cleaned = skill.trim().toLowerCase();
  return SKILL_SYNONYM_MAP[cleaned] || cleaned;
}

export function buildCanonicalSkillSet(skills: string[]): Set<string> {
  const set = new Set<string>();
  for (const s of skills || []) {
    const canon = canonicalizeSkill(s);
    if (canon) set.add(canon);
  }
  return set;
}
