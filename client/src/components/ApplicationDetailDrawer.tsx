import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen,
  CheckCircle2,
  Code2,
  Download,
  ExternalLink,
  Mail,
  Send,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch, getResumeDownloadUrl } from '../lib/api';
import type {
  ApplicationLog,
  ApplicationRecord,
  ApplicationStatus,
  FilteredEmail,
  InterviewPrepBrief,
} from '../types';
import { EmailCategoryPill, PlatformBadge, StatusPill } from './PlatformBadge';
import { MatchRing } from './ui/MatchRing';

interface ApplicationDetailDrawerProps {
  applicationId: string | null;
  onClose: () => void;
  onStatusUpdated: () => Promise<void>;
}

const ALL_STATUSES: ApplicationStatus[] = [
  'Discovered / Queued',
  'Submitted',
  'Shortlisted / OA',
  'Approved / Offer',
  'Rejected',
];

export function ApplicationDetailDrawer({
  applicationId,
  onClose,
  onStatusUpdated,
}: ApplicationDetailDrawerProps) {
  const [detail, setDetail] = useState<ApplicationRecord | null>(null);
  const [logs, setLogs] = useState<ApplicationLog[]>([]);
  const [emails, setEmails] = useState<FilteredEmail[]>([]);
  const [loading, setLoading] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [showPayload, setShowPayload] = useState(false);
  const [prepBrief, setPrepBrief] = useState<InterviewPrepBrief | null>(null);
  const [tailoredBullets, setTailoredBullets] = useState<string[]>([]);

  useEffect(() => {
    if (!applicationId) {
      setDetail(null);
      setPrepBrief(null);
      setTailoredBullets([]);
      return;
    }
    let active = true;
    setLoading(true);
    Promise.all([
      apiFetch<{
        application: ApplicationRecord;
        logs: ApplicationLog[];
        emails: FilteredEmail[];
      }>(`/api/applications/${applicationId}`),
      apiFetch<{ brief: InterviewPrepBrief; tailoredBullets: string[] }>(
        `/api/applications/${applicationId}/prep-brief`
      ).catch(() => null),
    ])
      .then(([res, prep]) => {
        if (!active) return;
        setDetail(res.application);
        setLogs(res.logs);
        setEmails(res.emails);
        if (prep) {
          setPrepBrief(prep.brief);
          setTailoredBullets(prep.tailoredBullets);
        }
      })
      .catch(console.error)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applicationId]);

  const handleStatusChange = async (newStatus: ApplicationStatus) => {
    if (!detail) return;
    setUpdatingStatus(true);
    try {
      await apiFetch(`/api/applications/${detail.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus }),
      });
      setDetail({ ...detail, status: newStatus });
      await onStatusUpdated();
    } finally {
      setUpdatingStatus(false);
    }
  };

  return (
    <AnimatePresence>
      {applicationId && (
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
            className="relative z-10 w-full max-w-[520px] bg-white dark:bg-[#0C0C0F] border-l border-zinc-200 dark:border-white/[0.08] h-full overflow-y-auto p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-zinc-200 dark:border-white/[0.08] pb-4">
              {detail ? (
                <div className="flex items-start gap-3 min-w-0">
                  <MatchRing score={detail.match_score} size={44} />
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <PlatformBadge platform={detail.platform} />
                      <StatusPill status={detail.status} />
                      {(detail.interview_round ?? 0) > 0 && (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-medium bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                          Round {detail.interview_round}
                        </span>
                      )}
                    </div>
                    <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                      {detail.role_title}
                    </h2>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {detail.company} • {detail.location} ({detail.work_mode}) •{' '}
                      <span className="font-mono text-zinc-700 dark:text-zinc-300">
                        {detail.stipend_or_ctc_label}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-zinc-500">Loading application...</div>
              )}

              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loading && !detail ? (
              <div className="py-12 text-center text-xs text-zinc-500">
                Loading eligibility &amp; email history...
              </div>
            ) : detail ? (
              <>
                <div className="surface-card rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-zinc-500">Stage:</span>
                    <select
                      disabled={updatingStatus}
                      value={detail.status}
                      onChange={(e) => handleStatusChange(e.target.value as ApplicationStatus)}
                      className="px-2.5 py-1 rounded-lg input-field text-xs font-medium"
                    >
                      {ALL_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    <a
                      href={getResumeDownloadUrl()}
                      className="px-2.5 py-1.5 rounded-lg btn-secondary text-xs inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Resume v{detail.resume_version}
                    </a>
                    <a
                      href={detail.apply_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 rounded-lg btn-primary text-xs inline-flex items-center gap-1.5"
                    >
                      Listing
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                {/* Eligibility Breakdown */}
                <div className="surface-card rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      Eligibility Criteria
                    </span>
                    <span className="font-mono text-[11px] text-zinc-500">
                      {detail.apply_method === 'auto_apply' ? 'Auto-Applied' : 'Manual'}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {(detail.eligibility_breakdown?.reasons || []).map((r, idx) => (
                      <div
                        key={idx}
                        className="flex items-start gap-2 text-xs text-zinc-600 dark:text-zinc-300"
                      >
                        {r.toLowerCase().includes('missing') || r.toLowerCase().includes('below') ? (
                          <XCircle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                        )}
                        <span>{r}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Pitch & Description */}
                <div className="surface-card rounded-xl p-4 space-y-3">
                  <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Submitted Pitch
                  </h3>
                  <p className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-[#09090B] border border-zinc-200 dark:border-white/[0.08] rounded-lg p-3">
                    {detail.tailored_pitch || 'Standard profile application submitted.'}
                  </p>
                  <div className="pt-1">
                    <h4 className="text-xs font-medium text-zinc-500 mb-1">Role Description</h4>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      {detail.description}
                    </p>
                  </div>
                </div>

                {/* Honest ATS Keyword Diff & Proof-of-Submission Payload */}
                <div className="surface-card rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      ATS Keyword Match &amp; Submission Proof
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowPayload((s) => !s)}
                      className="text-[11px] font-mono text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 inline-flex items-center gap-1"
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      {showPayload ? 'Hide Payload' : 'Inspect Payload'}
                    </button>
                  </div>

                  {detail.atsAnalysis && (
                    <div className="space-y-2">
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {detail.atsAnalysis.honestSummary}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {detail.atsAnalysis.matchedKeywords.map((kw) => (
                          <span
                            key={kw}
                            className="px-2 py-0.5 rounded text-[11px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                          >
                            ✓ {kw}
                          </span>
                        ))}
                        {detail.atsAnalysis.missingKeywords.map((kw) => (
                          <span
                            key={kw}
                            className="px-2 py-0.5 rounded text-[11px] bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                          >
                            Missing: {kw}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {showPayload && (
                    <pre className="rounded-lg bg-[#09090B] border border-white/[0.08] p-3 text-[10px] font-mono text-zinc-300 overflow-x-auto leading-relaxed">
                      {JSON.stringify(detail.application_payload || {}, null, 2)}
                    </pre>
                  )}

                  {detail.outreach_draft && (
                    <div className="pt-2 border-t border-zinc-200 dark:border-white/[0.06] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-medium text-zinc-500">
                          Recruiter Outreach Draft
                        </span>
                        <a
                          href={`https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent(
                            `Application for ${detail.role_title} at ${detail.company}`
                          )}&body=${encodeURIComponent(detail.outreach_draft)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] text-indigo-500 hover:underline inline-flex items-center gap-1"
                        >
                          <Send className="w-3 h-3" />
                          Open in Gmail ↗
                        </a>
                      </div>
                      <p className="text-[11px] text-zinc-600 dark:text-zinc-300 whitespace-pre-line bg-zinc-50 dark:bg-[#09090B] border border-zinc-200 dark:border-white/[0.08] rounded-lg p-2.5">
                        {detail.outreach_draft}
                      </p>
                    </div>
                  )}
                </div>

                {/* Interview Prep Brief & Tailored Resume Bullets */}
                {prepBrief && (
                  <div className="surface-card rounded-xl p-4 space-y-3">
                    <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                      <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
                      Auto-Generated Interview Prep Brief
                    </h3>
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-mono uppercase text-zinc-400">
                        Focus Topics
                      </div>
                      <ul className="space-y-1 text-xs text-zinc-600 dark:text-zinc-300">
                        {prepBrief.focusTopics.map((t, i) => (
                          <li key={i}>• {t}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-mono uppercase text-zinc-400">
                        Practice Questions
                      </div>
                      <ol className="space-y-1 text-xs text-zinc-600 dark:text-zinc-300 list-decimal list-inside">
                        {prepBrief.technicalQuestions.map((q, i) => (
                          <li key={i}>{q}</li>
                        ))}
                      </ol>
                    </div>
                    {tailoredBullets.length > 0 && (
                      <div className="space-y-1.5 pt-2 border-t border-zinc-200 dark:border-white/[0.06]">
                        <div className="text-[11px] font-mono uppercase text-zinc-400">
                          Tailored Resume Bullets
                        </div>
                        <ul className="space-y-1 text-[11px] text-zinc-600 dark:text-zinc-300">
                          {tailoredBullets.map((b, i) => (
                            <li key={i}>• {b}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* Linked Emails */}
                <div className="surface-card rounded-xl p-4 space-y-3">
                  <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 text-zinc-400" />
                    Matched Gmail Updates ({emails.length})
                  </h3>
                  {emails.length === 0 ? (
                    <p className="text-xs text-zinc-500">
                      No matched emails for {detail.company} yet.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {emails.map((email) => (
                        <div
                          key={email.id}
                          className="rounded-lg bg-zinc-50 dark:bg-[#09090B] border border-zinc-200 dark:border-white/[0.08] p-3 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <EmailCategoryPill category={email.category} />
                            <span className="text-[10px] font-mono text-zinc-400">
                              {new Date(email.received_at).toLocaleString()}
                            </span>
                          </div>
                          <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                            {email.subject}
                          </div>
                          <p className="text-xs text-zinc-600 dark:text-zinc-400 whitespace-pre-line leading-relaxed">
                            {email.body_text}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Vertical Audit Timeline */}
                <div className="surface-card rounded-xl p-4 space-y-3">
                  <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Activity Timeline
                  </h3>
                  <div className="relative pl-4 space-y-3">
                    <div className="absolute left-[5px] top-1.5 bottom-1.5 w-px bg-zinc-200 dark:bg-white/[0.08]" />
                    {logs.map((log) => (
                      <div key={log.id} className="relative text-xs">
                        <span className="absolute -left-[15px] top-1.5 w-2 h-2 rounded-full bg-indigo-400 ring-4 ring-white dark:ring-[#111114]" />
                        <div className="text-zinc-800 dark:text-zinc-200">{log.message}</div>
                        <div className="text-[10px] font-mono text-zinc-400 mt-0.5">
                          {new Date(log.created_at).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : null}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
