import { db } from '../db/client.js';
import type { QaCategory, QaVaultEntry, UserProfile } from '../types/domain.js';

interface DefaultPromptTemplate {
  question_key: string;
  question_variants: string[];
  category: QaCategory;
  buildAnswer: (profile?: Partial<UserProfile>) => string;
}

const DEFAULT_TEMPLATES: DefaultPromptTemplate[] = [
  {
    question_key: 'availability',
    question_variants: [
      'Availability / Start Date',
      'When can you start?',
      'Are you available immediately?',
    ],
    category: 'availability',
    buildAnswer: (profile) =>
      `Available to start immediately for ${
        profile?.opportunity_type === 'Full-Time' ? 'full-time onboarding' : 'a 2–6 month internship or full-time transition'
      } (${profile?.graduation_year || 2027} graduating cohort).`,
  },
  {
    question_key: 'expected_compensation',
    question_variants: [
      'Expected Stipend / CTC',
      'What are your salary or stipend expectations?',
      'Compensation expectation',
    ],
    category: 'compensation',
    buildAnswer: (profile) => {
      const stipend = Number(profile?.min_stipend_monthly || 20000);
      const ctcLpa = ((Number(profile?.min_ctc_annual || 1000000)) / 100000).toFixed(1);
      return `Aligned with standard market bands — targeting ≥₹${stipend.toLocaleString('en-IN')}/mo for internships or ≥₹${ctcLpa} LPA for full-time roles, flexible for high-growth teams.`;
    },
  },
  {
    question_key: 'why_hire_you',
    question_variants: [
      'Why should we hire you?',
      'Why are you a strong fit for this role?',
    ],
    category: 'motivation',
    buildAnswer: (profile) => {
      const topSkills = (profile?.skills || []).slice(0, 5).join(', ') || 'React, TypeScript, Node.js, PostgreSQL';
      return `I combine strong CS fundamentals (${profile?.degree || 'B.Tech'} ${profile?.branch || 'CSE'}, ${Number(profile?.cgpa || 8.0).toFixed(2)} CGPA) with hands-on product engineering across ${topSkills}, shipping tested code rapidly with minimal ramp-up.`;
    },
  },
  {
    question_key: 'notice_period',
    question_variants: [
      'Notice Period',
      'How soon can you join if selected?',
    ],
    category: 'availability',
    buildAnswer: () => 'Immediate joiner (0 days notice period). Ready to onboard within 1 week of offer confirmation.',
  },
  {
    question_key: 'location_relocation',
    question_variants: [
      'Location / Relocation',
      'Are you open to relocating or working on-site?',
      'Work Authorization',
    ],
    category: 'work_auth',
    buildAnswer: (profile) => {
      const cities = (profile?.preferred_cities || ['Bengaluru', 'Hyderabad', 'Remote']).join(', ');
      return `Authorized to work without sponsorship in India; open to Remote, Hybrid, and relocation across ${cities}.`;
    },
  },
];

export async function ensureDefaultQaVaultForUser(
  userId: string,
  profile?: Partial<UserProfile>
): Promise<void> {
  const existing = await db.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM public.qa_memory_vault WHERE user_id = $1`,
    [userId]
  );
  if (parseInt(existing.rows[0]?.count || '0', 10) > 0) return;

  let resolvedProfile = profile;
  if (!resolvedProfile) {
    const pRes = await db.query<UserProfile>(
      `SELECT * FROM public.user_profiles WHERE user_id = $1`,
      [userId]
    );
    resolvedProfile = pRes.rows[0];
  }

  for (const tpl of DEFAULT_TEMPLATES) {
    await db.query(
      `INSERT INTO public.qa_memory_vault (user_id, question_key, question_variants, answer_text, category)
       VALUES ($1, $2, $3::text[], $4, $5)
       ON CONFLICT (user_id, question_key) DO NOTHING`,
      [userId, tpl.question_key, tpl.question_variants, tpl.buildAnswer(resolvedProfile), tpl.category]
    );
  }
}

export async function listQaVaultEntries(userId: string): Promise<QaVaultEntry[]> {
  await ensureDefaultQaVaultForUser(userId);
  const { rows } = await db.query<QaVaultEntry>(
    `SELECT * FROM public.qa_memory_vault
     WHERE user_id = $1
     ORDER BY CASE category
       WHEN 'availability' THEN 1
       WHEN 'compensation' THEN 2
       WHEN 'motivation' THEN 3
       WHEN 'work_auth' THEN 4
       ELSE 5
     END, updated_at DESC`,
    [userId]
  );
  return rows;
}

export function mapQaAnswersForPayload(entries: QaVaultEntry[]): Record<string, string> {
  const mapped: Record<string, string> = {};
  for (const entry of entries) {
    const label = entry.question_variants?.[0] || entry.question_key;
    mapped[label] = entry.answer_text;
  }
  return mapped;
}

export async function upsertQaVaultEntry(
  userId: string,
  input: {
    id?: string;
    question_key: string;
    question_variants: string[];
    answer_text: string;
    category: QaCategory;
  }
): Promise<QaVaultEntry> {
  const cleanKey = input.question_key
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || `custom_${Date.now()}`;

  if (input.id) {
    const { rows } = await db.query<QaVaultEntry>(
      `UPDATE public.qa_memory_vault
       SET question_key = $1,
           question_variants = $2::text[],
           answer_text = $3,
           category = $4
       WHERE id = $5 AND user_id = $6
       RETURNING *`,
      [cleanKey, input.question_variants, input.answer_text.trim(), input.category, input.id, userId]
    );
    if (rows[0]) return rows[0];
  }

  const { rows } = await db.query<QaVaultEntry>(
    `INSERT INTO public.qa_memory_vault (user_id, question_key, question_variants, answer_text, category)
     VALUES ($1, $2, $3::text[], $4, $5)
     ON CONFLICT (user_id, question_key) DO UPDATE SET
       question_variants = EXCLUDED.question_variants,
       answer_text = EXCLUDED.answer_text,
       category = EXCLUDED.category
     RETURNING *`,
    [userId, cleanKey, input.question_variants, input.answer_text.trim(), input.category]
  );
  return rows[0];
}

export async function deleteQaVaultEntry(userId: string, id: string): Promise<boolean> {
  const { rowCount } = await db.query(
    `DELETE FROM public.qa_memory_vault WHERE id = $1 AND user_id = $2`,
    [id, userId]
  );
  return rowCount > 0;
}
