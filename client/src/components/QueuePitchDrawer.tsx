import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Code2, Copy, FileText, Mail, RotateCw, Send, Trash2, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { ApplicationRecord, UserProfile } from '../types';
import { PlatformBadge } from './PlatformBadge';
import { MatchRing } from './ui/MatchRing';

type PitchTone = 'Concise' | 'Technical' | 'Direct';

interface QueuePitchDrawerProps {
  application: ApplicationRecord | null;
  profile: UserProfile;
  initialTab?: 'pitch' | 'outreach' | 'payload';
  busy?: boolean;
  onClose: () => void;
  onSaveDraft: (appId: string, pitch: string) => void;
  onApprove: (appId: string, pitch: string) => Promise<void>;
  onDismiss: (appId: string) => Promise<void>;
}

function buildTonePitch(
  app: ApplicationRecord,
  profile: UserProfile,
  tone: PitchTone
): string {
  const matched =
    app.eligibility_breakdown?.matchedSkills?.slice(0, 4).join(', ') ||
    profile.skills?.slice(0, 4).join(', ') ||
    'TypeScript and full-stack development';

  if (tone === 'Concise') {
    return [
      `${profile.degree} (${profile.branch}, ${profile.graduation_year}) candidate with ${Number(profile.cgpa).toFixed(2)} CGPA applying for ${app.role_title} at ${app.company}.`,
      `Production experience with ${matched} aligns directly with your engineering requirements.`,
      `Available immediately for this ${app.work_mode.toLowerCase()} role and ready to contribute from week one.`,
    ].join(' ');
  }

  if (tone === 'Technical') {
    const project = profile.projects?.[0]?.name || 'scalable full-stack systems';
    return [
      `As a ${profile.degree} ${profile.branch} engineer (Class of ${profile.graduation_year}, ${Number(profile.cgpa).toFixed(2)} CGPA), I am applying for the ${app.role_title} position at ${app.company}.`,
      `Having engineered ${project}, I bring deep hands-on proficiency in ${matched} with strong focus on reliability and clean architecture.`,
      `I look forward to applying these systems fundamentals to ${app.company}'s stack in a ${app.work_mode.toLowerCase()} workflow.`,
    ].join(' ');
  }

  return [
    `Applying for ${app.role_title} at ${app.company}: I bring ${matched} skills and ${Number(profile.cgpa).toFixed(2)} CGPA (${profile.degree} ${profile.branch}, ${profile.graduation_year}).`,
    `My engineering work aligns cleanly with your core stack, and I move fast with tested commits and clear API contracts.`,
    `Available immediately to contribute in a ${app.work_mode.toLowerCase()} engineering team.`,
  ].join(' ');
}

function JsonHighlighted({ data }: { data: unknown }) {
  const lines = JSON.stringify(data, null, 2).split('\n');
  return (
    <pre className="font-mono text-[11px] leading-relaxed overflow-x-auto text-zinc-300">
      {lines.map((line, i) => {
        const keyMatch = line.match(/^(\s*)"([^"]+)":(.*)$/);
        if (keyMatch) {
          const [, indent, key, rest] = keyMatch;
          const isString = /^\s*"/.test(rest);
          const isBoolOrNum = /^\s*(true|false|null|\d+)/.test(rest);
          return (
            <div key={i}>
              <span>{indent}</span>
              <span className="text-sky-400">&quot;{key}&quot;</span>
              <span className="text-zinc-500">:</span>
              <span
                className={
                  isString
                    ? 'text-emerald-400'
                    : isBoolOrNum
                      ? 'text-amber-400'
                      : 'text-zinc-300'
                }
              >
                {rest}
              </span>
            </div>
          );
        }
        return (
          <div key={i} className="text-zinc-400">
            {line}
          </div>
        );
      })}
    </pre>
  );
}

export function QueuePitchDrawer({
  application,
  profile,
  initialTab = 'pitch',
  busy = false,
  onClose,
  onSaveDraft,
  onApprove,
  onDismiss,
}: QueuePitchDrawerProps) {
  const [tab, setTab] = useState<'pitch' | 'outreach' | 'payload'>(initialTab);
  const [pitch, setPitch] = useState('');
  const [outreach, setOutreach] = useState('');
  const [tone, setTone] = useState<PitchTone>('Technical');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, application?.id]);

  useEffect(() => {
    if (application) {
      setPitch(application.tailored_pitch || '');
      const matched =
        application.eligibility_breakdown?.matchedSkills?.slice(0, 4).join(', ') ||
        profile.skills?.slice(0, 3).join(', ') ||
        'TypeScript and full-stack development';
      const defaultOutreach = [
        `Hi ${application.company} Engineering Team,`,
        `I just applied for ${application.role_title} and wanted to introduce myself — I have shipped production code across ${matched}.`,
        `As a ${profile.graduation_year} ${profile.degree} (${profile.branch}) candidate with ${Number(profile.cgpa).toFixed(2)} CGPA, I can ramp quickly in your ${application.work_mode.toLowerCase()} workflow.`,
        `Happy to share code samples or jump on a brief call anytime.`,
      ].join('\n\n');
      setOutreach(application.outreach_draft || defaultOutreach);
    }
  }, [application, profile.branch, profile.cgpa, profile.degree, profile.graduation_year, profile.skills]);

  const handleRegenerate = (nextTone: PitchTone) => {
    setTone(nextTone);
    if (!application) return;
    const regenerated = buildTonePitch(application, profile, nextTone);
    setPitch(regenerated);
    onSaveDraft(application.id, regenerated);
    void apiFetch(`/api/applications/${application.id}/drafts`, {
      method: 'PATCH',
      body: JSON.stringify({ tailored_pitch: regenerated }),
    }).catch(() => {});
  };

  const handleSaveOutreach = (nextText: string) => {
    setOutreach(nextText);
    if (!application) return;
    void apiFetch(`/api/applications/${application.id}/drafts`, {
      method: 'PATCH',
      body: JSON.stringify({ outreach_draft: nextText }),
    }).catch(() => {});
  };

  const gmailComposeUrl = application
    ? `https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent(
        `Application for ${application.role_title} at ${application.company}`
      )}&body=${encodeURIComponent(outreach)}`
    : '#';

  return (
    <AnimatePresence>
      {application && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 320 }}
            className="relative z-10 w-full max-w-[480px] bg-white dark:bg-[#0C0C0F] border-l border-zinc-200 dark:border-white/[0.08] h-full flex flex-col shadow-2xl"
          >
            {/* Header */}
            <div className="p-5 border-b border-zinc-200 dark:border-white/[0.08] flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <MatchRing score={application.match_score} size={42} />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      {application.company}
                    </span>
                    <PlatformBadge platform={application.platform} />
                  </div>
                  <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 mt-0.5 leading-snug">
                    {application.role_title}
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {application.location} ({application.work_mode}) • {application.stipend_or_ctc_label}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Segmented Tab Bar */}
            <div className="px-5 pt-3">
              <div className="inline-flex p-0.5 rounded-lg bg-zinc-100 dark:bg-white/[0.04] border border-zinc-200 dark:border-white/[0.08]">
                {(
                  [
                    { id: 'pitch', label: 'Pitch & Match', icon: FileText },
                    { id: 'outreach', label: 'Outreach', icon: Mail },
                    { id: 'payload', label: 'Payload & Q&A', icon: Code2 },
                  ] as const
                ).map((item) => {
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTab(item.id)}
                      className={`relative px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                        active
                          ? 'text-zinc-900 dark:text-zinc-100'
                          : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="queueDrawerTab"
                          className="absolute inset-0 rounded-md bg-white dark:bg-[#16161B] border border-zinc-200 dark:border-white/[0.08] shadow-sm"
                          transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                        />
                      )}
                      <item.icon className="w-3.5 h-3.5 relative z-10" />
                      <span className="relative z-10">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {tab === 'pitch' ? (
                <>
                  {/* Skill Match Breakdown */}
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Skill Match Breakdown
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(application.eligibility_breakdown?.matchedSkills || []).map((s) => (
                        <span
                          key={s}
                          className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                        >
                          ✓ {s}
                        </span>
                      ))}
                      {(application.eligibility_breakdown?.missingSkills || []).map((s) => (
                        <span
                          key={s}
                          className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                        >
                          Missing: {s}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Distraction-Free Pitch Editor */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Application Pitch (3-sentence summary)
                      </label>
                      <div className="inline-flex items-center gap-1 rounded-lg bg-zinc-100 dark:bg-white/[0.04] p-0.5 border border-zinc-200 dark:border-white/[0.08]">
                        {(['Concise', 'Technical', 'Direct'] as const).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => handleRegenerate(t)}
                            className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors ${
                              tone === t
                                ? 'bg-white dark:bg-[#16161B] text-zinc-900 dark:text-zinc-100 shadow-sm'
                                : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => handleRegenerate(tone)}
                          title="Regenerate pitch"
                          className="p-1 text-zinc-400 hover:text-zinc-200"
                        >
                          <RotateCw className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={6}
                      value={pitch}
                      onChange={(e) => {
                        setPitch(e.target.value);
                        onSaveDraft(application.id, e.target.value);
                      }}
                      className="w-full p-3.5 rounded-xl input-field text-xs leading-relaxed resize-none"
                    />
                  </div>

                  {/* Role Description */}
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      Role Summary
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      {application.description}
                    </p>
                  </div>
                </>
              ) : tab === 'outreach' ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        Direct Recruiter / Founder Cold Outreach
                      </div>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        Edit or launch directly in Gmail alongside your queued application.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(outreach).catch(() => {});
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1800);
                      }}
                      className="px-2.5 py-1 rounded-lg btn-secondary text-[11px] inline-flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>

                  <textarea
                    rows={8}
                    value={outreach}
                    onChange={(e) => handleSaveOutreach(e.target.value)}
                    className="w-full p-3.5 rounded-xl input-field text-xs leading-relaxed resize-none"
                  />

                  <a
                    href={gmailComposeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2 px-3.5 rounded-lg btn-secondary text-xs inline-flex items-center justify-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Open Pre-Filled in Gmail ↗
                  </a>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Standardized JSON payload mapped from your RoleSync profile &amp; Q&amp;A Memory Vault:
                  </div>
                  <div className="rounded-xl bg-[#09090B] border border-white/[0.08] p-4">
                    <JsonHighlighted
                      data={{
                        ...application.application_payload,
                        coverPitch: pitch,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="p-4 border-t border-zinc-200 dark:border-white/[0.08] flex items-center justify-between gap-2 bg-zinc-50/70 dark:bg-[#09090B]/80">
              <button
                type="button"
                disabled={busy}
                onClick={() => void onDismiss(application.id)}
                className="px-3 py-2 rounded-lg btn-secondary text-xs inline-flex items-center gap-1.5 hover:text-rose-500"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Dismiss
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => void onApprove(application.id, pitch)}
                className="px-4 py-2 rounded-lg btn-primary text-xs inline-flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                {busy ? 'Submitting...' : 'Approve & Submit'}
              </button>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
