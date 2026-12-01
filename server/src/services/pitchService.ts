import { env } from '../config/env.js';
import type { EligibilityBreakdown, JobListing, User, UserProfile } from '../types/domain.js';

export type PitchTone = 'concise' | 'technical' | 'direct';

async function callConfiguredLlm(systemPrompt: string, userPrompt: string): Promise<string | null> {
  if (env.GEMINI_API_KEY) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_MODEL}:generateContent?key=${env.GEMINI_API_KEY}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }],
            },
          ],
          generationConfig: { temperature: 0.4 },
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) return text;
      }
    } catch {
      // fall through cleanly
    }
  }

  if (env.OPENAI_API_KEY) {
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: env.AI_MODEL,
          temperature: 0.4,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const text = data.choices?.[0]?.message?.content?.trim();
        if (text) return text;
      }
    } catch {
      // Fallback safely
    }
  }

  return null;
}

export async function generateTailoredPitch(
  user: User,
  profile: UserProfile,
  job: JobListing,
  eligibility: EligibilityBreakdown,
  tone: PitchTone = 'technical'
): Promise<string> {
  const matched =
    eligibility.matchedSkills.slice(0, 4).join(', ') ||
    profile.skills.slice(0, 3).join(', ') ||
    'full-stack engineering';
  const projectHint = profile.projects?.[0]?.name
    ? `built ${profile.projects[0].name}`
    : profile.experience?.[0]?.title
      ? `worked as ${profile.experience[0].title} at ${profile.experience[0].company}`
      : 'shipped production web and backend systems';

  let fallbackPitch: string;
  if (tone === 'concise') {
    fallbackPitch = [
      `${profile.degree} (${profile.branch}, ${profile.graduation_year}) candidate with ${Number(profile.cgpa).toFixed(2)} CGPA applying for ${job.title} at ${job.company_name}.`,
      `Direct hands-on experience with ${matched} aligns cleanly with your core engineering requirements.`,
      `Available immediately in a ${job.work_mode} capacity and ready to deliver production code from week one.`,
    ].join(' ');
  } else if (tone === 'direct') {
    fallbackPitch = [
      `Applying for ${job.title} at ${job.company_name}: I bring ${matched} skills and ${Number(profile.cgpa).toFixed(2)} CGPA (${profile.degree} ${profile.branch}, ${profile.graduation_year}).`,
      `Most recently, I ${projectHint} with measurable latency and reliability gains.`,
      `Ready to take ownership of shipping features immediately in your ${job.work_mode} team.`,
    ].join(' ');
  } else {
    fallbackPitch = [
      `I am a ${profile.degree} (${profile.branch}) candidate graduating in ${profile.graduation_year} with a ${Number(profile.cgpa).toFixed(2)} CGPA, applying for the ${job.title} position at ${job.company_name}.`,
      `Having ${projectHint}, I bring hands-on proficiency in ${matched}, aligning directly with ${job.company_name}'s technical stack.`,
      `I am eager to contribute immediately in a ${job.work_mode} setting and bring strong problem-solving ownership to your engineering team.`,
    ].join(' ');
  }

  const aiText = await callConfiguredLlm(
    `Write an exact 3-sentence tailored job application pitch in a ${tone} developer tone. Be crisp, specific to the matched skills and company, and do not use placeholders or bullet points.`,
    `Candidate: ${user.full_name}, ${profile.degree} ${profile.branch} (${profile.graduation_year}), CGPA ${profile.cgpa}, Skills: ${matched}, Project/Exp: ${projectHint}. Role: ${job.title} at ${job.company_name} (${job.work_mode}).`
  );

  return aiText || fallbackPitch;
}

export async function generateOutreachDraft(
  user: User,
  profile: UserProfile,
  job: JobListing,
  eligibility: EligibilityBreakdown
): Promise<string> {
  const matched =
    eligibility.matchedSkills.slice(0, 4).join(', ') ||
    profile.skills.slice(0, 3).join(', ') ||
    'TypeScript and full-stack systems';
  const proofPoint = profile.projects?.[0]
    ? `shipped ${profile.projects[0].name} (${(profile.projects[0].techStack || []).slice(0, 3).join(', ')})`
    : profile.experience?.[0]
      ? `engineered production work as ${profile.experience[0].title} at ${profile.experience[0].company}`
      : `built end-to-end services with ${matched}`;

  const linkLine = profile.github_url || profile.portfolio_url || profile.linkedin_url || '';

  const fallbackLines = [
    `Hi ${job.company_name} Engineering Team,`,
    `I just applied for the ${job.title} role and wanted to share a brief note — I have ${proofPoint} using ${matched}.`,
    `As a ${profile.graduation_year} ${profile.degree} (${profile.branch}) builder (${Number(profile.cgpa).toFixed(2)} CGPA), I can ramp up fast in a ${job.work_mode} workflow${linkLine ? ` — GitHub/Profile: ${linkLine}` : ''}.`,
    `Would love 10 minutes to discuss how I can contribute to ${job.company_name}. — ${user.full_name}`,
  ].join('\n\n');

  const aiDraft = await callConfiguredLlm(
    'Write a crisp, human 4-line cold outreach email to an engineering recruiter or founder. No fluff, no buzzwords, no placeholders. Reference the exact matched skills and project.',
    `From: ${user.full_name} (${profile.degree} ${profile.branch}, ${profile.graduation_year}, links: ${linkLine || 'attached resume'})\nTo: ${job.company_name} Hiring Team\nRole: ${job.title}\nMatched Skills: ${matched}\nProof: ${proofPoint}`
  );

  return aiDraft || fallbackLines;
}
