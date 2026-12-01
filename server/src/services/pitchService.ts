import { env } from '../config/env.js';
import type { EligibilityBreakdown, JobListing, User, UserProfile } from '../types/domain.js';

export async function generateTailoredPitch(
  user: User,
  profile: UserProfile,
  job: JobListing,
  eligibility: EligibilityBreakdown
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

  const fallbackPitch = [
    `I am a ${profile.degree} (${profile.branch}) candidate graduating in ${profile.graduation_year} with a ${profile.cgpa} CGPA, applying for the ${job.title} position at ${job.company_name}.`,
    `Having ${projectHint}, I bring hands-on proficiency in ${matched}, aligning directly with ${job.company_name}'s technical stack.`,
    `I am eager to contribute immediately in a ${job.work_mode} setting and bring strong problem-solving ownership to your engineering team.`,
  ].join(' ');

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
            {
              role: 'system',
              content:
                'Write an exact 3-sentence tailored job application pitch. Be crisp, confident, specific to the matched skills and company, and do not use placeholders or bullet points.',
            },
            {
              role: 'user',
              content: `Candidate: ${user.full_name}, ${profile.degree} ${profile.branch} (${profile.graduation_year}), CGPA ${profile.cgpa}, Skills: ${matched}, Project/Exp: ${projectHint}. Role: ${job.title} at ${job.company_name} (${job.work_mode}).`,
            },
          ],
        }),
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

  return fallbackPitch;
}
