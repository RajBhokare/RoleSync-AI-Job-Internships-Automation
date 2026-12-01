import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  FileSearch,
  FileText,
  Mail,
  Plus,
  Send,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { EnrichedJob, InterviewPrepBrief } from '../types';
import { PlatformBadge } from './PlatformBadge';
import { MatchRing } from './ui/MatchRing';

interface JobDetailDrawerProps {
  job: EnrichedJob | null;
  busy?: boolean;
  onClose: () => void;
  onQueueOrApply: (job: EnrichedJob) => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

type DrawerTab = 'overview' | 'pitch' | 'outreach' | 'prep' | 'payload';

export function JobDetailDrawer({
  job,
  busy = false,
  onClose,
  onQueueOrApply,
  onToast,
}: JobDetailDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>('overview');
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [pitch, setPitch] = useState('');
  const [tailoredBullets, setTailoredBullets] = useState<string[]>([]);
  const [outreach, setOutreach] = useState('');
  const [interviewPrep, setInterviewPrep] = useState<InterviewPrepBrief | null>(null);
  const [payloadPreview, setPayloadPreview] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    if (!job) {
      setPitch('');
      setTailoredBullets([]);
      setOutreach('');
      setInterviewPrep(null);
      setPayloadPreview(null);
      return;
    }
    setTab('overview');
    let active = true;
    setLoadingPreview(true);
    apiFetch<{
      payload: Record<string, unknown>;
      pitch?: string;
      tailoredBullets?: string[];
      outreachDraft?: string;
      interviewPrep?: InterviewPrepBrief;
    }>(`/api/applications/preview-payload/${job.id}`)
      .then((res) => {
        if (!active) return;
        setPayloadPreview(res.payload);
        setPitch(res.pitch || '');
        setTailoredBullets(res.tailoredBullets || []);
        setOutreach(res.outreachDraft || '');
        setInterviewPrep(res.interviewPrep || null);
      })
      .catch(() => {
        // leave empty cleanly
      })
      .finally(() => {
        if (active) setLoadingPreview(false);
      });
    return () => {
      active = false;
    };
  }, [job?.id]);

  const gmailComposeUrl = job
    ? `https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent(
        `Application for ${job.title} at ${job.company_name}`
      )}&body=${encodeURIComponent(outreach)}`
    : '#';

  const handleCopyText = async (text: string, label: string) => {
    if (!text) return;
    await navigator.clipboard.writeText(text).catch(() => {});
    onToast(`${label} copied to clipboard.`, 'success');
  };

  return (
    <AnimatePresence>
      {job && (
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
            className="relative z-10 w-full max-w-[500px] bg-white dark:bg-[#0C0C0F] border-l border-zinc-200 dark:border-white/[0.08] h-full flex flex-col shadow-2xl"
          >
            {/* Header */}
            <div className="p-5 border-b border-zinc-200 dark:border-white/[0.08] flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <MatchRing score={job.eligibility.matchScore} size={42} />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      {job.company_name}
                    </span>
                    {(job.sources?.length ? job.sources : [{ platform: job.primary_platform }]).map(
                      (s) => (
                        <PlatformBadge key={s.platform} platform={s.platform} />
                      )
                    )}
                    {job.eligibility.watchlistBoosted && (
                      <span className="px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 text-[10px] font-mono">
                        Watchlist +8
                      </span>
                    )}
                  </div>
                  <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 mt-0.5 leading-snug">
                    {job.title}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-zinc-500 mt-1">
                    <span>{job.locations?.join(', ') || 'Remote'}</span>
                    <span>•</span>
                    <span className="text-zinc-700 dark:text-zinc-300">{job.compensation}</span>
                  </div>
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

            {/* 5-Tab Navigation Bar */}
            <div className="px-5 pt-3 overflow-x-auto">
              <div className="inline-flex p-0.5 rounded-lg bg-zinc-100 dark:bg-white/[0.04] border border-zinc-200 dark:border-white/[0.08] whitespace-nowrap">
                {(
                  [
                    { id: 'overview', label: 'ATS Diff', icon: FileSearch },
                    { id: 'pitch', label: 'Pitch & Bullets', icon: FileText },
                    { id: 'outreach', label: 'Outreach', icon: Mail },
                    { id: 'prep', label: 'Interview Prep', icon: BookOpen },
                    { id: 'payload', label: 'Q&A Audit', icon: Code2 },
                  ] as const
                ).map((item) => {
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTab(item.id)}
                      className={`relative px-2.5 py-1.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                        active
                          ? 'text-zinc-900 dark:text-zinc-100'
                          : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="jobDetailDrawerTab"
                          className="absolute inset-0 rounded-md bg-white dark:bg-[#16161B] border border-zinc-200 dark:border-white/[0.08] shadow-sm"
                          transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                        />
                      )}
                      <item.icon className="w-3 h-3 relative z-10" />
                      <span className="relative z-10">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {tab === 'overview' && (
                <>
                  {/* Honest ATS Keyword Diff */}
                  <div className="surface-card rounded-xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        Honest ATS Keyword Diff
                      </span>
                      <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {job.atsAnalysis?.resumeMatchRatio ?? job.eligibility.matchScore}% resume overlap
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                      {job.atsAnalysis?.honestSummary ||
                        'Keywords compared directly against your uploaded resume text and skills.'}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {(job.atsAnalysis?.matchedKeywords || job.eligibility.matchedSkills).map(
                        (kw) => (
                          <span
                            key={kw}
                            className="px-2 py-0.5 rounded-md text-[11px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                          >
                            ✓ {kw}
                          </span>
                        )
                      )}
                      {(job.atsAnalysis?.missingKeywords || job.eligibility.missingSkills).map(
                        (kw) => (
                          <span
                            key={kw}
                            className="px-2 py-0.5 rounded-md text-[11px] bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                          >
                            Missing: {kw}
                          </span>
                        )
                      )}
                    </div>
                  </div>

                  {/* Hard Gate Eligibility Checks */}
                  <div className="surface-card rounded-xl p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        Eligibility Gatekeeper
                      </span>
                      <span className="font-mono text-[10px] uppercase text-zinc-400">
                        {job.eligibility.eligibilityStatus ||
                          (job.eligibility.isEligible ? 'eligible' : 'ineligible')}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {job.eligibility.reasons.map((r, i) => (
                        <div
                          key={i}
                          className="flex items-start gap-2 text-xs text-zinc-600 dark:text-zinc-300"
                        >
                          {r.toLowerCase().includes('missing') ||
                          r.toLowerCase().includes('below') ||
                          r.toLowerCase().includes('requires') ||
                          r.toLowerCase().includes('outside') ? (
                            <XCircle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                          )}
                          <span>{r}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Verified Source & Description */}
                  <div className="surface-card rounded-xl p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                        Role Description
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        HTTPS Verified
                      </span>
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed whitespace-pre-line">
                      {job.description_snippet || 'Live external posting verified by RoleSync.'}
                    </p>
                  </div>
                </>
              )}

              {tab === 'pitch' && (
                <div className="space-y-4">
                  <div className="surface-card rounded-xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        Tailored Application Pitch
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyText(pitch, 'Application pitch')}
                        className="px-2 py-1 rounded-lg btn-secondary text-[11px] inline-flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3" />
                        Copy
                      </button>
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed bg-zinc-50 dark:bg-[#09090B] border border-zinc-200 dark:border-white/[0.08] rounded-lg p-3">
                      {loadingPreview ? 'Generating tailored pitch...' : pitch}
                    </p>
                  </div>

                  <div className="surface-card rounded-xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        Honest Tailored Resume Bullets
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(
                            tailoredBullets.map((b) => `• ${b}`).join('\n'),
                            'Tailored resume bullets'
                          )
                        }
                        className="px-2 py-1 rounded-lg btn-secondary text-[11px] inline-flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3" />
                        Copy Bullets
                      </button>
                    </div>
                    <p className="text-[11px] text-zinc-500">
                      Reframed strictly from your real saved projects &amp; experience highlighting matched stack keywords:
                    </p>
                    <ul className="space-y-2">
                      {(loadingPreview ? ['Drafting honest project bullets...'] : tailoredBullets).map(
                        (bullet, i) => (
                          <li
                            key={i}
                            className="rounded-lg bg-zinc-50 dark:bg-[#09090B] border border-zinc-200 dark:border-white/[0.08] p-2.5 text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed"
                          >
                            • {bullet}
                          </li>
                        )
                      )}
                    </ul>
                  </div>
                </div>
              )}

              {tab === 'outreach' && (
                <div className="surface-card rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        Founder / Recruiter Cold Outreach
                      </h3>
                      <p className="text-[11px] text-zinc-500">
                        4-line personalized note referencing your matched stack &amp; projects.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyText(outreach, 'Outreach draft')}
                      className="px-2.5 py-1 rounded-lg btn-secondary text-[11px] inline-flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      Copy
                    </button>
                  </div>
                  <textarea
                    rows={7}
                    value={loadingPreview ? 'Preparing personalized outreach...' : outreach}
                    onChange={(e) => setOutreach(e.target.value)}
                    className="w-full p-3 rounded-lg input-field text-xs leading-relaxed resize-none"
                  />
                  <a
                    href={gmailComposeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2 px-3 rounded-lg btn-primary text-xs inline-flex items-center justify-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Open Pre-Filled in Gmail ↗
                  </a>
                </div>
              )}

              {tab === 'prep' && (
                <div className="space-y-4">
                  {loadingPreview || !interviewPrep ? (
                    <div className="surface-card rounded-xl p-6 text-center text-xs text-zinc-500">
                      Generating role-specific interview preparation brief...
                    </div>
                  ) : (
                    <>
                      <div className="surface-card rounded-xl p-4 space-y-2">
                        <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          Core Focus Areas
                        </div>
                        <ul className="space-y-1.5 text-xs text-zinc-600 dark:text-zinc-300">
                          {interviewPrep.focusTopics.map((topic, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 mt-1.5 shrink-0" />
                              <span>{topic}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="surface-card rounded-xl p-4 space-y-2">
                        <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          Likely Technical Prompts
                        </div>
                        <ol className="space-y-2 text-xs text-zinc-600 dark:text-zinc-300 list-decimal list-inside">
                          {interviewPrep.technicalQuestions.map((q, idx) => (
                            <li key={idx} className="leading-relaxed">
                              {q}
                            </li>
                          ))}
                        </ol>
                      </div>

                      <div className="surface-card rounded-xl p-4 space-y-2">
                        <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          Smart Questions to Ask
                        </div>
                        <ul className="space-y-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                          {interviewPrep.questionsToAsk.map((q, idx) => (
                            <li key={idx}>• {q}</li>
                          ))}
                        </ul>
                        <div className="pt-2 border-t border-zinc-200 dark:border-white/[0.06] text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                          Tip: {interviewPrep.preparationTip}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {tab === 'payload' && (
                <div className="space-y-3">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Exact JSON payload with mapped Q&amp;A Memory Vault screener answers:
                  </div>
                  <pre className="rounded-xl bg-[#09090B] border border-white/[0.08] p-4 text-[11px] font-mono text-zinc-300 overflow-x-auto leading-relaxed">
                    {loadingPreview
                      ? 'Building payload preview...'
                      : JSON.stringify(payloadPreview || {}, null, 2)}
                  </pre>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="p-4 border-t border-zinc-200 dark:border-white/[0.08] flex items-center justify-between gap-2 bg-zinc-50/70 dark:bg-[#09090B]/80">
              {(!job.applicationStatus || job.applicationStatus === 'Discovered / Queued') && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onQueueOrApply(job)}
                  className="px-3.5 py-2 rounded-lg btn-secondary text-xs inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {job.applicationStatus === 'Discovered / Queued'
                    ? 'Approve & Submit'
                    : 'Queue for Review'}
                </button>
              )}

              <a
                href={job.verified_apply_url}
                target="_blank"
                rel="noopener noreferrer"
                className="ml-auto px-4 py-2 rounded-lg btn-primary text-xs inline-flex items-center gap-1.5"
              >
                Direct Apply ↗
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
