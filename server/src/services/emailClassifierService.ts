import { env } from '../config/env.js';
import type { ApplicationStatus, EmailCategory, EmailClassificationResult } from '../types/domain.js';
import { extractEmailDomain, normalizeCompany } from '../utils/crypto.js';

export interface RawEmailInput {
  gmailMessageId: string;
  threadId?: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  snippet: string;
  bodyText: string;
  receivedAt: string;
  headers?: Record<string, string>;
}

export interface ClassifiedEmailOutput {
  isCareerEmail: boolean;
  classification: EmailClassificationResult;
  category?: EmailCategory;
  confidence: number;
  reason: string;
  detectedCompany: string;
  detectedRole: string;
  targetAppStatus?: ApplicationStatus;
  extractedDeadline?: string | null;
  deadlineLabel?: string | null;
  actionLink?: string | null;
}

function extractActionLink(text: string): string | null {
  const urls = text.match(/https:\/\/[^\s<>"')]+/gi) || [];
  if (urls.length === 0) return null;
  const preferred = urls.find((u) =>
    /(hackerrank|codility|codesignal|hackerearth|unstop|hirevue|mettl|shl|calendly|meet\.google|zoom\.us|assessment|interview|test)/i.test(
      u
    )
  );
  const chosen = preferred ?? urls[0] ?? '';
  return chosen ? chosen.replace(/[.,;!?]+$/, '') : null;
}

export function extractDeadlineMetadata(
  email: RawEmailInput,
  category?: EmailCategory
): {
  extractedDeadline: string | null;
  deadlineLabel: string | null;
  actionLink: string | null;
} {
  const fullText = `${email.subject}\n${email.snippet}\n${email.bodyText}`;
  const actionLink = extractActionLink(fullText);
  const baseMs = new Date(email.receivedAt || Date.now()).getTime() || Date.now();

  const hoursMatch = fullText.match(/\bwithin\s+(\d{1,3})\s+hours?\b/i) ||
    fullText.match(/\bin\s+(\d{1,3})\s+hours?\b/i);
  if (hoursMatch?.[1]) {
    const hrs = Math.min(336, Math.max(1, parseInt(hoursMatch[1], 10)));
    const deadlineIso = new Date(baseMs + hrs * 3_600_000).toISOString();
    const prefix = category === 'INTERVIEW_INVITE' ? 'Schedule Interview' : 'Complete OA';
    return {
      extractedDeadline: deadlineIso,
      deadlineLabel: `${prefix} within ${hrs}h`,
      actionLink,
    };
  }

  const daysMatch = fullText.match(/\bwithin\s+(\d{1,2})\s+days?\b/i);
  if (daysMatch?.[1]) {
    const days = Math.min(14, Math.max(1, parseInt(daysMatch[1], 10)));
    const deadlineIso = new Date(baseMs + days * 86_400_000).toISOString();
    const prefix = category === 'INTERVIEW_INVITE' ? 'Interview Slot' : 'Assessment Due';
    return {
      extractedDeadline: deadlineIso,
      deadlineLabel: `${prefix} within ${days}d`,
      actionLink,
    };
  }

  if (/\bbefore sunday\b|\bby sunday\b/i.test(fullText)) {
    const d = new Date(baseMs);
    const daysUntilSunday = (7 - d.getDay()) % 7 || 7;
    const deadlineIso = new Date(baseMs + daysUntilSunday * 86_400_000).toISOString();
    return {
      extractedDeadline: deadlineIso,
      deadlineLabel: category === 'INTERVIEW_INVITE' ? 'Interview scheduling due Sunday' : 'Assessment due Sunday',
      actionLink,
    };
  }

  // Match explicit calendar dates like "before Dec 5, 11:59 PM", "by Dec 12", or "by 2026-12-10"
  const explicitDateMatch = fullText.match(
    /\b(?:before|by|due|until)\s+((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}(?:,?\s*\d{4})?(?:\s*(?:at|,)?\s*\d{1,2}:\d{2}\s*(?:AM|PM))?|\d{4}-\d{2}-\d{2})/i
  );
  if (explicitDateMatch?.[1]) {
    let rawDateStr = explicitDateMatch[1].trim();
    if (!/\d{4}/.test(rawDateStr)) {
      rawDateStr = `${rawDateStr}, ${new Date(baseMs).getFullYear()}`;
    }
    const parsedDate = new Date(rawDateStr);
    if (!Number.isNaN(parsedDate.getTime())) {
      return {
        extractedDeadline: parsedDate.toISOString(),
        deadlineLabel: `${category === 'INTERVIEW_INVITE' ? 'Interview due' : 'OA due'} ${explicitDateMatch[1].trim()}`,
        actionLink,
      };
    }
  }

  if (category === 'OA_ASSESSMENT') {
    return {
      extractedDeadline: new Date(baseMs + 48 * 3_600_000).toISOString(),
      deadlineLabel: 'Online Assessment window (~48h)',
      actionLink,
    };
  }

  if (category === 'INTERVIEW_INVITE') {
    return {
      extractedDeadline: new Date(baseMs + 36 * 3_600_000).toISOString(),
      deadlineLabel: 'Book interview slot (~36h)',
      actionLink,
    };
  }

  return { extractedDeadline: null, deadlineLabel: null, actionLink };
}

const NOISE_SENDER_PATTERNS = [
  /flipkart\.com$/i,
  /amazon\.(in|com)$/i,
  /myntra\.com$/i,
  /nykaa\.com$/i,
  /netflix\.com$/i,
  /spotify\.com$/i,
  /youtube\.com$/i,
  /instagram\.com$/i,
  /facebookmail\.com$/i,
  /x\.com$/i,
  /twitter\.com$/i,
  /quora\.com$/i,
  /medium\.com$/i,
  /substack\.com$/i,
  /hdfcbank\.com$/i,
  /icicibank\.com$/i,
  /sbi\.co\.in$/i,
  /paytm\.com$/i,
];

const ATS_TRUSTED_DOMAINS = [
  'greenhouse.io',
  'lever.co',
  'ashbyhq.com',
  'myworkday.com',
  'workday.com',
  'smartrecruiters.com',
  'hackerrank.com',
  'codility.com',
  'codesignal.com',
  'hackerearth.com',
  'internshala.com',
  'unstop.com',
  'icims.com',
  'breezyhr.com',
  'wellfound.com',
];

const HARD_NOISE_PATTERNS: Array<{ rx: RegExp; reason: string }> = [
  { rx: /\b(one[- ]time password|your otp is|verification code is|2fa code|security code|login pin)\b/i, reason: 'OTP / 2FA security verification code excluded' },
  { rx: /\b(flat \d+% off|flash sale|mega sale|coupon code|promo code|black friday|limited[- ]time deal|shop now|cart awaits)\b/i, reason: 'Promotional / shopping campaign excluded' },
  { rx: /\b(order #?\d+.*(shipped|delivered|confirmed)|payment receipt|upi transaction|bank statement|electricity bill|emi due)\b/i, reason: 'Transactional / billing receipt excluded' },
  { rx: /\b(liked your post|new follower|started following you|mentioned you in|reacted to your|digest from|top stories for you|weekly newsletter)\b/i, reason: 'Social notification / newsletter digest excluded' },
  { rx: /\b(jobs you may be interested in|new jobs match your alert|recommended jobs for you|people also viewed)\b/i, reason: 'Generic job-alert digest excluded (only direct application updates synced)' },
];

export function statusForCategory(category: EmailCategory): ApplicationStatus {
  switch (category) {
    case 'APPLICATION_RECEIPT':
      return 'Submitted';
    case 'OA_ASSESSMENT':
    case 'INTERVIEW_INVITE':
      return 'Shortlisted / OA';
    case 'OFFER_LETTER':
      return 'Approved / Offer';
    case 'REJECTION_NOTICE':
      return 'Rejected';
  }
}

function extractCompanyFromEmail(
  senderName: string,
  senderEmail: string,
  subject: string,
  bodyText: string,
  knownCompanies: string[]
): string {
  const combined = `${senderName} ${subject} ${bodyText}`.toLowerCase();
  const domain = extractEmailDomain(senderEmail);

  // 1. Check against known companies user applied to or in catalog
  for (const company of knownCompanies) {
    const norm = normalizeCompany(company);
    if (!norm) continue;
    if (domain.includes(norm) || combined.includes(company.toLowerCase())) {
      return company;
    }
  }

  // 2. Subject patterns: "Application to Stripe", "Interview with Postman", "Razorpay - Online Assessment"
  const subjectPatterns = [
    /(?:application (?:to|at|for)|interview (?:with|at)|offer from|update from|assessment (?:from|at))\s+([A-Z][A-Za-z0-9&. ]{1,28})/,
    /^([A-Z][A-Za-z0-9&.]{1,24})\s*(?:[-:|—]|Team|Recruiting|Careers|Talent)/,
  ];
  for (const rx of subjectPatterns) {
    const m = subject.match(rx);
    if (m?.[1]) return m[1].trim();
  }

  // 3. Sender domain fallback if non-ATS
  if (domain && !ATS_TRUSTED_DOMAINS.some((d) => domain.endsWith(d)) && !domain.includes('gmail.com')) {
    const base = domain.split('.')[0];
    return base.charAt(0).toUpperCase() + base.slice(1);
  }

  return senderName.replace(/\b(recruiting|talent|careers|team|hr|no-reply|noreply)\b/gi, '').trim() || 'Unknown Company';
}

function extractRoleFromEmail(subject: string, bodyText: string): string {
  const combined = `${subject}\n${bodyText}`;
  const m = combined.match(
    /(?:for the |role of |position of |application for |applying for )([A-Z][A-Za-z0-9/&() -]{4,55}?(?:Intern|Engineer|Developer|Analyst|Associate))/
  );
  if (m?.[1]) return m[1].trim();
  return '';
}

async function classifyWithConfiguredLlm(email: RawEmailInput): Promise<{
  category: EmailClassificationResult;
  confidence: number;
  reason: string;
  detectedCompany?: string;
  detectedRole?: string;
} | null> {
  const systemInstruction =
    'Classify an email strictly into ONE category: APPLICATION_RECEIPT, OA_ASSESSMENT, INTERVIEW_INVITE, OFFER_LETTER, REJECTION_NOTICE, or NON_CAREER_NOISE (newsletters, job alert digests, OTPs, promos, social notifications, personal). Return JSON: { category, confidence (0-1), reason, detectedCompany, detectedRole }.';
  const emailPrompt = `From: ${email.senderName} <${email.senderEmail}>\nSubject: ${email.subject}\nBody: ${email.bodyText.slice(0, 1500)}`;

  if (env.GEMINI_API_KEY) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_MODEL}:generateContent?key=${env.GEMINI_API_KEY}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${systemInstruction}\n\n${emailPrompt}` }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0 },
        }),
        signal: AbortSignal.timeout(7000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (raw) return JSON.parse(raw);
      }
    } catch {
      // fall through cleanly
    }
  }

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
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: emailPrompt },
        ],
      }),
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = data.choices?.[0]?.message?.content;
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function classifyCareerEmail(
  email: RawEmailInput,
  knownCompanies: string[] = []
): Promise<ClassifiedEmailOutput> {
  const domain = extractEmailDomain(email.senderEmail);
  const fullText = `${email.subject}\n${email.snippet}\n${email.bodyText}`;
  const isTrustedAts = ATS_TRUSTED_DOMAINS.some((d) => domain.endsWith(d));

  // Stage 1A: Strong career override markers
  const hasExplicitCareerSignals =
    /\b(online assessment|coding assessment|coding test|hackerrank|codility|interview invitation|schedule your interview|offer letter|pleased to offer|thank you for applying|application received|not moving forward|unfortunately.*application|shortlisted for)\b/i.test(
      fullText
    );

  // Stage 1B: Strict exclusion heuristics
  if (!isTrustedAts && !hasExplicitCareerSignals) {
    if (NOISE_SENDER_PATTERNS.some((rx) => rx.test(domain))) {
      return {
        isCareerEmail: false,
        classification: 'NON_CAREER_NOISE',
        confidence: 0.99,
        reason: `Excluded non-career sender domain (${domain})`,
        detectedCompany: '',
        detectedRole: '',
      };
    }
  }

  for (const rule of HARD_NOISE_PATTERNS) {
    if (rule.rx.test(fullText) && !(isTrustedAts && hasExplicitCareerSignals)) {
      return {
        isCareerEmail: false,
        classification: 'NON_CAREER_NOISE',
        confidence: 0.97,
        reason: rule.reason,
        detectedCompany: '',
        detectedRole: '',
      };
    }
  }

  if (email.headers?.['list-unsubscribe'] && !isTrustedAts && !hasExplicitCareerSignals) {
    return {
      isCareerEmail: false,
      classification: 'NON_CAREER_NOISE',
      confidence: 0.94,
      reason: 'Bulk mailing list / newsletter (List-Unsubscribe header without direct ATS update)',
      detectedCompany: '',
      detectedRole: '',
    };
  }

  // Stage 2A: Optional LLM classification (Gemini / OpenAI)
  const llm = await classifyWithConfiguredLlm(email);
  if (llm && llm.category) {
    if (llm.category === 'NON_CAREER_NOISE') {
      return {
        isCareerEmail: false,
        classification: 'NON_CAREER_NOISE',
        confidence: llm.confidence ?? 0.92,
        reason: llm.reason || 'Classified as non-career noise by AI classifier',
        detectedCompany: '',
        detectedRole: '',
      };
    }
    const category = llm.category as EmailCategory;
    const detectedCompany =
      llm.detectedCompany ||
      extractCompanyFromEmail(email.senderName, email.senderEmail, email.subject, email.bodyText, knownCompanies);
    const detectedRole =
      llm.detectedRole || extractRoleFromEmail(email.subject, email.bodyText);
    const deadlineMeta = extractDeadlineMetadata(email, category);

    return {
      isCareerEmail: true,
      classification: category,
      category,
      confidence: llm.confidence ?? 0.93,
      reason: llm.reason || `LLM classified as ${category}`,
      detectedCompany,
      detectedRole,
      targetAppStatus: statusForCategory(category),
      ...deadlineMeta,
    };
  }

  // Stage 2B: Deterministic NLP intent classifier
  const company = extractCompanyFromEmail(
    email.senderName,
    email.senderEmail,
    email.subject,
    email.bodyText,
    knownCompanies
  );
  const role = extractRoleFromEmail(email.subject, email.bodyText);

  if (
    /\b(offer letter|pleased to offer|formally extend an offer|congratulations[,! ]+you (?:have been|are) selected|internship offer|employment offer|joining bonus)\b/i.test(
      fullText
    )
  ) {
    const deadlineMeta = extractDeadlineMetadata(email, 'OFFER_LETTER');
    return {
      isCareerEmail: true,
      classification: 'OFFER_LETTER',
      category: 'OFFER_LETTER',
      confidence: 0.97,
      reason: 'Matched offer letter / selection confirmation language',
      detectedCompany: company,
      detectedRole: role,
      targetAppStatus: 'Approved / Offer',
      ...deadlineMeta,
    };
  }

  if (
    /\b(unfortunately|not moving forward|regret to inform|not be proceeding|other candidates whose qualifications|position has been filled|not shortlisted|unable to move forward)\b/i.test(
      fullText
    )
  ) {
    return {
      isCareerEmail: true,
      classification: 'REJECTION_NOTICE',
      category: 'REJECTION_NOTICE',
      confidence: 0.95,
      reason: 'Matched application rejection / non-selection phrasing',
      detectedCompany: company,
      detectedRole: role,
      targetAppStatus: 'Rejected',
      extractedDeadline: null,
      deadlineLabel: null,
      actionLink: null,
    };
  }

  if (
    /\b(interview invitation|schedule (?:your|an) interview|invite you to (?:an|the) interview|technical interview|hiring manager round|hr discussion|next round.*interview|pick a slot|calendly\.com)\b/i.test(
      fullText
    )
  ) {
    const deadlineMeta = extractDeadlineMetadata(email, 'INTERVIEW_INVITE');
    return {
      isCareerEmail: true,
      classification: 'INTERVIEW_INVITE',
      category: 'INTERVIEW_INVITE',
      confidence: 0.96,
      reason: 'Matched interview scheduling / round invitation',
      detectedCompany: company,
      detectedRole: role,
      targetAppStatus: 'Shortlisted / OA',
      ...deadlineMeta,
    };
  }

  if (
    /\b(online assessment|coding assessment|coding test|coding challenge|hackerrank|codility|codesignal|hackerearth|take-home assignment|aptitude test|oa link|shortlisted for.*round)\b/i.test(
      fullText
    )
  ) {
    const deadlineMeta = extractDeadlineMetadata(email, 'OA_ASSESSMENT');
    return {
      isCareerEmail: true,
      classification: 'OA_ASSESSMENT',
      category: 'OA_ASSESSMENT',
      confidence: 0.96,
      reason: 'Matched online assessment / coding test invitation',
      detectedCompany: company,
      detectedRole: role,
      targetAppStatus: 'Shortlisted / OA',
      ...deadlineMeta,
    };
  }

  if (
    /\b(thank you for applying|application (?:has been )?received|we received your application|application confirmation|thanks for applying|successfully submitted your application)\b/i.test(
      fullText
    )
  ) {
    const deadlineMeta = extractDeadlineMetadata(email, 'APPLICATION_RECEIPT');
    return {
      isCareerEmail: true,
      classification: 'APPLICATION_RECEIPT',
      category: 'APPLICATION_RECEIPT',
      confidence: 0.94,
      reason: 'Matched ATS application receipt confirmation',
      detectedCompany: company,
      detectedRole: role,
      targetAppStatus: 'Submitted',
      extractedDeadline: null,
      deadlineLabel: null,
      actionLink: deadlineMeta.actionLink,
    };
  }

  return {
    isCareerEmail: false,
    classification: 'NON_CAREER_NOISE',
    confidence: 0.9,
    reason: 'No direct job application lifecycle intent detected — strictly excluded from Career Inbox',
    detectedCompany: '',
    detectedRole: '',
  };
}
