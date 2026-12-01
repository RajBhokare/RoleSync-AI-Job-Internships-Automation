import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Mail,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch, getResumeDownloadUrl } from '../lib/api';
import type {
  ApplicationLog,
  ApplicationRecord,
  ApplicationStatus,
  FilteredEmail,
} from '../types';
import { EmailCategoryPill, PlatformBadge, StatusPill } from './PlatformBadge';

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

  useEffect(() => {
    if (!applicationId) {
      setDetail(null);
      return;
    }
    let active = true;
    setLoading(true);
    apiFetch<{
      application: ApplicationRecord;
      logs: ApplicationLog[];
      emails: FilteredEmail[];
    }>(`/api/applications/${applicationId}`)
      .then((res) => {
        if (!active) return;
        setDetail(res.application);
        setLogs(res.logs);
        setEmails(res.emails);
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
            className="fixed inset-0 bg-black/65 backdrop-blur-sm"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 280 }}
            className="relative z-10 w-full max-w-2xl bg-[#0B111E] border-l border-white/10 h-full overflow-y-auto p-6 space-y-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
              {detail ? (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <PlatformBadge platform={detail.platform} />
                    <StatusPill status={detail.status} />
                    <span className="text-xs font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded-full">
                      {detail.match_score}% Match
                    </span>
                  </div>
                  <h2 className="text-xl font-bold text-white">{detail.role_title}</h2>
                  <div className="text-sm text-slate-300">
                    {detail.company} • {detail.location} ({detail.work_mode}) •{' '}
                    <span className="text-indigo-300 font-medium">{detail.stipend_or_ctc_label}</span>
                  </div>
                </div>
              ) : (
                <div className="text-sm text-slate-400">Loading application...</div>
              )}

              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loading && !detail ? (
              <div className="py-12 text-center text-sm text-slate-400">
                Loading full eligibility &amp; email history...
              </div>
            ) : detail ? (
              <>
                {/* Quick Actions */}
                <div className="flex flex-wrap items-center justify-between gap-3 glass-card rounded-2xl p-4">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400">Pipeline Stage:</span>
                    <select
                      disabled={updatingStatus}
                      value={detail.status}
                      onChange={(e) => handleStatusChange(e.target.value as ApplicationStatus)}
                      className="px-3 py-1.5 rounded-xl bg-slate-950 border border-white/15 text-xs font-semibold text-white"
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
                      className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200 inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {detail.resume_filename || 'Resume'} (v{detail.resume_version})
                    </a>
                    <a
                      href={detail.apply_url}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/30 text-xs font-semibold text-indigo-200 inline-flex items-center gap-1.5"
                    >
                      Source Post
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>

                {/* Eligibility Breakdown */}
                <div className="glass-card rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                      Eligibility &amp; Match Breakdown
                    </h3>
                    <span className="text-xs font-mono text-slate-400">
                      Applied via {detail.apply_method === 'auto_apply' ? 'Auto-Apply' : '1-Click Apply'}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {(detail.eligibility_breakdown?.reasons || []).map((r, idx) => (
                      <div key={idx} className="flex items-start gap-2 text-xs text-slate-300">
                        {r.toLowerCase().includes('missing') || r.toLowerCase().includes('below') ? (
                          <XCircle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        )}
                        <span>{r}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Tailored Pitch & Description */}
                <div className="glass-card rounded-2xl p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-indigo-400" />
                    Submitted Tailored 3-Sentence Pitch
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-200 bg-slate-950/60 border border-white/10 rounded-xl p-3">
                    {detail.tailored_pitch || 'Standard profile application submitted.'}
                  </p>
                  <div className="pt-2">
                    <h4 className="text-xs font-semibold text-slate-400 mb-1.5 flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5" /> Job Description
                    </h4>
                    <p className="text-xs text-slate-300 leading-relaxed">{detail.description}</p>
                  </div>
                </div>

                {/* Linked Career Email Thread History */}
                <div className="glass-card rounded-2xl p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Mail className="w-4 h-4 text-amber-300" />
                    Linked Career Gmail Thread History ({emails.length})
                  </h3>
                  {emails.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      No Gmail updates matched to {detail.company} yet. Connect or sync Career Inbox to automatically match OA, interview, or offer threads.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {emails.map((email) => (
                        <div
                          key={email.id}
                          className="rounded-xl bg-slate-950/70 border border-white/10 p-3.5 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <EmailCategoryPill category={email.category} />
                            <span className="text-[11px] text-slate-400">
                              {new Date(email.received_at).toLocaleString()}
                            </span>
                          </div>
                          <div className="text-xs font-semibold text-white">{email.subject}</div>
                          <div className="text-[11px] text-slate-400">
                            From: {email.sender_name} &lt;{email.sender_email}&gt;
                          </div>
                          <p className="text-xs text-slate-300 whitespace-pre-line leading-relaxed">
                            {email.body_text}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Audit Timeline */}
                <div className="glass-card rounded-2xl p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Clock className="w-4 h-4 text-slate-400" />
                    Application Audit Timeline
                  </h3>
                  <div className="space-y-2.5">
                    {logs.map((log) => (
                      <div key={log.id} className="flex items-start gap-2.5 text-xs">
                        <span className="w-2 h-2 rounded-full bg-indigo-400 mt-1.5 shrink-0" />
                        <div className="flex-1">
                          <div className="text-slate-200">{log.message}</div>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {new Date(log.created_at).toLocaleString()}
                          </div>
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
