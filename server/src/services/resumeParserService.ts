import mammoth from 'mammoth';
import { createRequire } from 'node:module';
import { env } from '../config/env.js';
import type { EducationEntry, ExperienceEntry, ProjectEntry } from '../types/domain.js';

const require = createRequire(import.meta.url);
// Load pdf-parse internal implementation directly to prevent ESM index self-test execution
const pdfParse = require('pdf-parse/lib/pdf-parse.js') as (
  dataBuffer: Buffer
) => Promise<{ text: string }>;

export interface ParsedResumeData {
  fullName?: string;
  email?: string;
  phone?: string;
  degree?: string;
  branch?: string;
  currentYear?: string;
  graduationYear?: number;
  cgpa?: number;
  percentage?: number;
  skills: string[];
  projects: ProjectEntry[];
  experience: ExperienceEntry[];
  educationHistory: EducationEntry[];
  githubUrl?: string;
  linkedinUrl?: string;
  portfolioUrl?: string;
  rawText: string;
  parserEngine: 'gemini' | 'openai' | 'heuristic';
}

const CANONICAL_SKILLS: Array<{ canonical: string; patterns: RegExp[] }> = [
  { canonical: 'React', patterns: [/\breact(\.?js)?\b/i] },
  { canonical: 'TypeScript', patterns: [/\btypescript\b/i, /\bts\b/] },
  { canonical: 'JavaScript', patterns: [/\bjavascript\b/i, /\becmascript\b/i, /\bes6\b/i] },
  { canonical: 'Next.js', patterns: [/\bnext(\.?js)?\b/i] },
  { canonical: 'Tailwind CSS', patterns: [/\btailwind(\s*css)?\b/i] },
  { canonical: 'HTML/CSS', patterns: [/\bhtml5?\b/i, /\bcss3?\b/i] },
  { canonical: 'Node.js', patterns: [/\bnode(\.?js)?\b/i] },
  { canonical: 'Express.js', patterns: [/\bexpress(\.?js)?\b/i] },
  { canonical: 'Python', patterns: [/\bpython\b/i] },
  { canonical: 'Java', patterns: [/\bjava\b(?!script)/i] },
  { canonical: 'C++', patterns: [/\bc\+\+\b/i, /\bcpp\b/i] },
  { canonical: 'C', patterns: [/(?:^|[\s,/])C(?:$|[\s,/])/] },
  { canonical: 'Go', patterns: [/\bgolang\b/i] },
  { canonical: 'Rust', patterns: [/\brust\b/i] },
  { canonical: 'PostgreSQL', patterns: [/\bpostgres(ql)?\b/i] },
  { canonical: 'MySQL', patterns: [/\bmysql\b/i] },
  { canonical: 'MongoDB', patterns: [/\bmongodb\b/i, /\bmongoose\b/i] },
  { canonical: 'Redis', patterns: [/\bredis\b/i] },
  { canonical: 'SQL', patterns: [/\bsql\b/i] },
  { canonical: 'Prisma', patterns: [/\bprisma\b/i] },
  { canonical: 'GraphQL', patterns: [/\bgraphql\b/i] },
  { canonical: 'REST APIs', patterns: [/\brest(\s*apis?)?\b/i, /\brestful\b/i] },
  { canonical: 'Docker', patterns: [/\bdocker\b/i] },
  { canonical: 'Kubernetes', patterns: [/\bkubernetes\b/i, /\bk8s\b/i] },
  { canonical: 'AWS', patterns: [/\baws\b/i, /\bamazon web services\b/i] },
  { canonical: 'GCP', patterns: [/\bgcp\b/i, /\bgoogle cloud\b/i] },
  { canonical: 'Supabase', patterns: [/\bsupabase\b/i] },
  { canonical: 'Firebase', patterns: [/\bfirebase\b/i] },
  { canonical: 'Git', patterns: [/\bgit\b/i, /\bgithub\b/i] },
  { canonical: 'CI/CD', patterns: [/\bci\/cd\b/i, /\bgithub actions\b/i] },
  { canonical: 'Linux', patterns: [/\blinux\b/i, /\bubuntu\b/i] },
  { canonical: 'Machine Learning', patterns: [/\bmachine learning\b/i, /\bml\b/] },
  { canonical: 'Deep Learning', patterns: [/\bdeep learning\b/i] },
  { canonical: 'PyTorch', patterns: [/\bpytorch\b/i] },
  { canonical: 'TensorFlow', patterns: [/\btensorflow\b/i] },
  { canonical: 'LangChain', patterns: [/\blangchain\b/i] },
  { canonical: 'NLP', patterns: [/\bnlp\b/i, /\bnatural language processing\b/i] },
  { canonical: 'LLMs', patterns: [/\bllms?\b/i, /\bopenai\b/i, /\bgemini\b/i] },
  { canonical: 'FastAPI', patterns: [/\bfastapi\b/i] },
  { canonical: 'Django', patterns: [/\bdjango\b/i] },
  { canonical: 'Spring Boot', patterns: [/\bspring\s*boot\b/i] },
  { canonical: 'React Native', patterns: [/\breact native\b/i] },
  { canonical: 'Flutter', patterns: [/\bflutter\b/i] },
  { canonical: 'Figma', patterns: [/\bfigma\b/i] },
  { canonical: 'UI/UX', patterns: [/\bui\/ux\b/i, /\bux design\b/i] },
  { canonical: 'Data Structures & Algorithms', patterns: [/\bdsa\b/i, /\bdata structures\b/i] },
  { canonical: 'System Design', patterns: [/\bsystem design\b/i] },
];

export async function extractTextFromResumeBuffer(
  buffer: Buffer,
  mimeType: string,
  filename: string
): Promise<string> {
  const lower = filename.toLowerCase();
  if (mimeType.includes('pdf') || lower.endsWith('.pdf')) {
    const parsed = await pdfParse(buffer);
    return parsed.text || '';
  }
  if (
    mimeType.includes('wordprocessingml') ||
    lower.endsWith('.docx')
  ) {
    const result = await mammoth.extractRawText({ buffer });
    return result.value || '';
  }
  return buffer.toString('utf8');
}

function extractSection(text: string, sectionNames: string[]): string {
  const lines = text.split(/\r?\n/);
  const headerRegex = new RegExp(`^\\s*(?:${sectionNames.join('|')})\\b[:\\s-]*$`, 'i');
  const nextHeaderRegex =
    /^\s*(?:education|experience|work experience|internships|projects|technical skills|skills|achievements|certifications|publications|summary|objective|links)\b[:\s-]*$/i;

  let capturing = false;
  const collected: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!capturing && headerRegex.test(trimmed)) {
      capturing = true;
      continue;
    }
    if (capturing) {
      if (nextHeaderRegex.test(trimmed) && collected.length > 0) {
        break;
      }
      if (trimmed) collected.push(trimmed);
    }
  }
  return collected.join('\n');
}

export function parseResumeTextHeuristic(text: string): ParsedResumeData {
  const normalized = text.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n').map((l) => l.trim()).filter(Boolean);

  // Full name heuristic: first non-email/non-url short line
  const fullName = lines.find(
    (l) => l.length >= 3 && l.length <= 48 && !l.includes('@') && !/https?:\/\//i.test(l) && !/resume|curriculum/i.test(l)
  );

  const emailMatch = normalized.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const phoneMatch = normalized.match(/(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{3,5}\)?[\s-]?)?\d{3,5}[\s-]?\d{4,5}/);

  const githubMatch = normalized.match(/https?:\/\/(?:www\.)?github\.com\/[a-zA-Z0-9_-]+/i);
  const linkedinMatch = normalized.match(/https?:\/\/(?:www\.)?linkedin\.com\/in\/[a-zA-Z0-9_-]+/i);
  const allUrls = normalized.match(/https?:\/\/[^\s)>,]+/gi) || [];
  const portfolioUrl = allUrls.find(
    (u) => !/github\.com|linkedin\.com|mailto:/i.test(u)
  );

  // Skills extraction
  const skills: string[] = [];
  for (const item of CANONICAL_SKILLS) {
    if (item.patterns.some((rx) => rx.test(normalized))) {
      skills.push(item.canonical);
    }
  }

  // Degree & branch detection
  let degree: string | undefined;
  const degreePatterns: Array<[RegExp, string]> = [
    [/\b(b\.?\s*tech|bachelor of technology)\b/i, 'B.Tech'],
    [/\b(b\.?\s*e\.?|bachelor of engineering)\b/i, 'B.E.'],
    [/\b(m\.?\s*tech|master of technology)\b/i, 'M.Tech'],
    [/\b(mca|master of computer applications)\b/i, 'MCA'],
    [/\b(bca|bachelor of computer applications)\b/i, 'BCA'],
    [/\b(b\.?\s*sc|bachelor of science)\b/i, 'B.Sc'],
    [/\b(m\.?\s*sc|master of science)\b/i, 'M.Sc'],
  ];
  for (const [rx, label] of degreePatterns) {
    if (rx.test(normalized)) {
      degree = label;
      break;
    }
  }

  let branch: string | undefined;
  const branchPatterns: Array<[RegExp, string]> = [
    [/\b(computer science|cse|cs\b)/i, 'Computer Science & Engineering'],
    [/\b(information technology|it\b)/i, 'Information Technology'],
    [/\b(artificial intelligence|ai\s*&\s*ml|aiml)/i, 'Artificial Intelligence & ML'],
    [/\b(data science)\b/i, 'Data Science'],
    [/\b(electronics|ece|communication engineering)\b/i, 'Electronics & Communication'],
    [/\b(software engineering)\b/i, 'Software Engineering'],
  ];
  for (const [rx, label] of branchPatterns) {
    if (rx.test(normalized)) {
      branch = label;
      break;
    }
  }

  // CGPA & Percentage
  let cgpa: number | undefined;
  let percentage: number | undefined;
  const cgpaMatch = normalized.match(/(?:cgpa|gpa|cpi)[:\s-]*(\d\.\d{1,2})(?:\s*\/\s*(10|4(?:\.0)?))?/i);
  if (cgpaMatch) {
    const val = parseFloat(cgpaMatch[1]);
    const scale = cgpaMatch[2] ? parseFloat(cgpaMatch[2]) : val <= 4.0 ? 4 : 10;
    if (scale === 4) {
      cgpa = Number(((val / 4) * 10).toFixed(2));
    } else if (val <= 10) {
      cgpa = Number(val.toFixed(2));
    }
  }
  const pctMatch = normalized.match(/(\d{2}(?:\.\d{1,2})?)\s*%/);
  if (pctMatch) {
    const pct = parseFloat(pctMatch[1]);
    if (pct >= 35 && pct <= 100) {
      percentage = Number(pct.toFixed(2));
      if (!cgpa) {
        cgpa = Number((pct / 9.5).toFixed(2));
        if (cgpa > 10) cgpa = 10;
      }
    }
  }
  if (cgpa && !percentage) {
    percentage = Number(Math.min(100, cgpa * 9.5).toFixed(2));
  }

  // Graduation Year
  let graduationYear: number | undefined;
  const gradRangeMatch = normalized.match(/20(2[2-9]|30)\s*[-–—to]+\s*(?:expected\s*)?(20(?:2[4-9]|30))/i);
  if (gradRangeMatch) {
    graduationYear = parseInt(gradRangeMatch[2], 10);
  } else {
    const gradSingle = normalized.match(/(?:class of|graduation|expected|batch of)[:\s]*(20(?:2[4-9]|30))/i);
    if (gradSingle) {
      graduationYear = parseInt(gradSingle[1], 10);
    }
  }

  let currentYear: string | undefined;
  if (graduationYear) {
    const currentCalendarYear = new Date().getFullYear();
    const diff = graduationYear - currentCalendarYear;
    if (diff <= 0) currentYear = 'Graduated';
    else if (diff === 1) currentYear = '4th Year';
    else if (diff === 2) currentYear = '3rd Year';
    else if (diff === 3) currentYear = '2nd Year';
    else currentYear = '1st Year';
  }

  // Projects extraction
  const projectsSection = extractSection(normalized, ['projects', 'personal projects', 'academic projects']);
  const projects: ProjectEntry[] = [];
  if (projectsSection) {
    const projectLines = projectsSection.split('\n').slice(0, 12);
    let currentProj: ProjectEntry | null = null;
    for (const line of projectLines) {
      const clean = line.replace(/^[•\-*]\s*/, '').trim();
      if (!clean) continue;
      if (!line.startsWith('•') && !line.startsWith('-') && clean.length < 85 && (!currentProj || currentProj.description.length > 25)) {
        if (currentProj) projects.push(currentProj);
        const techMatches = CANONICAL_SKILLS.filter((s) =>
          s.patterns.some((p) => p.test(clean))
        ).map((s) => s.canonical);
        currentProj = {
          name: clean.split('|')[0].split('—')[0].trim(),
          description: clean,
          techStack: techMatches,
        };
      } else if (currentProj) {
        currentProj.description = `${currentProj.description} ${clean}`.trim().slice(0, 260);
        const extraTech = CANONICAL_SKILLS.filter((s) =>
          s.patterns.some((p) => p.test(clean))
        ).map((s) => s.canonical);
        currentProj.techStack = Array.from(new Set([...currentProj.techStack, ...extraTech]));
      }
    }
    if (currentProj) projects.push(currentProj);
  }

  // Experience extraction
  const expSection = extractSection(normalized, ['experience', 'work experience', 'internships']);
  const experience: ExperienceEntry[] = [];
  if (expSection) {
    const expLines = expSection.split('\n').slice(0, 10);
    let currentExp: ExperienceEntry | null = null;
    for (const line of expLines) {
      const clean = line.replace(/^[•\-*]\s*/, '').trim();
      if (!clean) continue;
      if (!line.startsWith('•') && !line.startsWith('-') && clean.length < 90 && (!currentExp || currentExp.highlights.length > 20)) {
        if (currentExp) experience.push(currentExp);
        const parts = clean.split(/[@|–—-]/).map((p) => p.trim());
        currentExp = {
          title: parts[0] || clean,
          company: parts[1] || 'Tech Organization',
          duration: parts[2] || 'Recent',
          highlights: '',
        };
      } else if (currentExp) {
        currentExp.highlights = `${currentExp.highlights} ${clean}`.trim().slice(0, 260);
      }
    }
    if (currentExp) experience.push(currentExp);
  }

  // Education section
  const eduSection = extractSection(normalized, ['education', 'academics']);
  const educationHistory: EducationEntry[] = [];
  if (eduSection || degree) {
    educationHistory.push({
      institution: eduSection.split('\n')[0]?.slice(0, 80) || 'University / Institute of Technology',
      degree: degree || 'B.Tech',
      branch: branch || 'Computer Science & Engineering',
      year: graduationYear ? String(graduationYear) : undefined,
      score: cgpa ? `${cgpa} CGPA` : percentage ? `${percentage}%` : undefined,
    });
  }

  return {
    fullName,
    email: emailMatch?.[0],
    phone: phoneMatch?.[0]?.trim(),
    degree,
    branch,
    currentYear,
    graduationYear,
    cgpa,
    percentage,
    skills,
    projects: projects.slice(0, 4),
    experience: experience.slice(0, 4),
    educationHistory,
    githubUrl: githubMatch?.[0],
    linkedinUrl: linkedinMatch?.[0],
    portfolioUrl,
    rawText: normalized,
    parserEngine: 'heuristic',
  };
}

async function parseResumeWithOpenAI(text: string): Promise<Partial<ParsedResumeData> | null> {
  if (!env.OPENAI_API_KEY) return null;
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.AI_MODEL,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'Extract structured resume JSON with keys: fullName, email, phone, degree, branch, currentYear, graduationYear (number), cgpa (number out of 10), percentage (number), skills (string[]), projects ({name,description,techStack}[]), experience ({title,company,duration,highlights}[]), educationHistory ({institution,degree,branch,year,score}[]), githubUrl, linkedinUrl, portfolioUrl.',
          },
          { role: 'user', content: text.slice(0, 9000) },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = data.choices?.[0]?.message?.content;
    if (!content) return null;
    return JSON.parse(content) as Partial<ParsedResumeData>;
  } catch {
    return null;
  }
}

async function parseResumeWithGemini(text: string): Promise<Partial<ParsedResumeData> | null> {
  if (!env.GEMINI_API_KEY) return null;
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${env.GEMINI_API_KEY}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: `Extract structured JSON from this resume. Return valid JSON only with keys: fullName, email, phone, degree, branch, currentYear, graduationYear (number), cgpa (number out of 10), percentage (number), skills (string[]), projects (array of {name,description,techStack}), experience (array of {title,company,duration,highlights}), educationHistory (array of {institution,degree,branch,year,score}), githubUrl, linkedinUrl, portfolioUrl.\n\nResume:\n${text.slice(0, 9000)}`,
              },
            ],
          },
        ],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) return null;
    return JSON.parse(raw) as Partial<ParsedResumeData>;
  } catch {
    return null;
  }
}

export async function parseResumeBuffer(
  buffer: Buffer,
  mimeType: string,
  filename: string
): Promise<ParsedResumeData> {
  const rawText = await extractTextFromResumeBuffer(buffer, mimeType, filename);
  const heuristic = parseResumeTextHeuristic(rawText);

  const geminiResult = await parseResumeWithGemini(rawText);
  if (geminiResult) {
    return {
      ...heuristic,
      ...geminiResult,
      skills: geminiResult.skills?.length ? geminiResult.skills : heuristic.skills,
      projects: geminiResult.projects?.length ? geminiResult.projects : heuristic.projects,
      experience: geminiResult.experience?.length ? geminiResult.experience : heuristic.experience,
      educationHistory: geminiResult.educationHistory?.length
        ? geminiResult.educationHistory
        : heuristic.educationHistory,
      rawText,
      parserEngine: 'gemini',
    };
  }

  const openaiResult = await parseResumeWithOpenAI(rawText);
  if (openaiResult) {
    return {
      ...heuristic,
      ...openaiResult,
      skills: openaiResult.skills?.length ? openaiResult.skills : heuristic.skills,
      projects: openaiResult.projects?.length ? openaiResult.projects : heuristic.projects,
      experience: openaiResult.experience?.length ? openaiResult.experience : heuristic.experience,
      educationHistory: openaiResult.educationHistory?.length
        ? openaiResult.educationHistory
        : heuristic.educationHistory,
      rawText,
      parserEngine: 'openai',
    };
  }

  return heuristic;
}
