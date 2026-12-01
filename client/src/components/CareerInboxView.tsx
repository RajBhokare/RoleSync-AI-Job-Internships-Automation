import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  FlaskConical,
  Link2,
  Mail,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Unlink,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { EmailCategory, FilteredEmail, GmailConnection, SyncReport } from '../types';
import { EmailCategoryPill, PlatformBadge, StatusPill } from './PlatformBadge';

interface CareerInboxViewProps {
  onSynced: () => Promise<void>;
  onOpenApplication: (appId: string) => void;
  onToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const CATEGORY_FILTERS: Array<{ value: 'All' | EmailCategory; label: string }> = [
  { value: 'All', label: 'All Career' },
  { value: 'OA_ASSESSMENT', label: 'OA / Test' },
  { value: 'INTERVIEW_INVITE', label: 'Interviews' },
  { value: 'OFFER_LETTER', label: 'Offers' },
  { value: 'APPLICATION_RECEIPT', label: 'Receipts' },
  { value: 'REJECTION_NOTICE', label: 'Rejections' },
];

export function CareerInboxView({
  onSynced,
  onOpenApplication,
  onToast,
}: CareerInboxViewProps) {
  const [connection, setConnection] = useState<GmailConnection | null>(null);
  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [emails, setEmails] = useState<FilteredEmail[]>([]);
  const [selectedEmail, setSelectedEmail] = useState<FilteredEmail | null>(null);
  const [lastReport, setLastReport] = useState<SyncReport | null>(null);
  const [category, setCategory] = useState<'All' | EmailCategory>('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [showTester, setShowTester] = useState(false);
  const [simSenderName, setSimSenderName] = useState('Flipkart Deals');
  const [simSenderEmail, setSimSenderEmail] = useState('offers@flipkart.com');
  const [simSubject, setSimSubject] = useState('Flash Sale: Flat 70% OFF on Laptops!');
  const [simBody, setSimBody] = useState(
    'Shop now during our Mega Sale with promo code SAVE70. Unsubscribe anytime.'
  );
  const [simResult, setSimResult] = useState<string | null>(null);

  const loadInbox = async () => {
    setLoading(true);
    try {
      const [statusRes, emailsRes] = await Promise.all([
        apiFetch<{ connection: GmailConnection | null; oauthConfigured: boolean }>(
          '/api/gmail/status'
        ),
        apiFetch<{ emails: FilteredEmail[] }>(
          `/api/gmail/emails?category=${encodeURIComponent(category)}&search=${encodeURIComponent(search)}`
        ),
      ]);
      setConnection(statusRes.connection);
      setOauthConfigured(statusRes.oauthConfigured);
      setEmails(emailsRes.emails);
      if (emailsRes.emails.length > 0 && !selectedEmail) {
        setSelectedEmail(emailsRes.emails[0]);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load Career Inbox', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadInbox();
  }, [category]);

  const handleConnectGmail = async () => {
    setSyncing(true);
    try {
      if (oauthConfigured) {
        const res = await apiFetch<{ configured: boolean; url?: string }>('/api/gmail/oauth/url');
        if (res.configured && res.url) {
          window.location.href = res.url;
          return;
        }
      }
      const res = await apiFetch<{ connection: GmailConnection; syncReport: SyncReport }>(
        '/api/gmail/connect-sandbox',
        { method: 'POST', body: JSON.stringify({}) }
      );
      setConnection(res.connection);
      setLastReport(res.syncReport);
      await loadInbox();
      await onSynced();
      onToast(
        `Connected Career Gmail (${res.syncReport.keptCareerEmails.length} kept, ${res.syncReport.excludedNoiseCount} noise excluded).`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gmail connection failed', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const res = await apiFetch<{ syncReport: SyncReport }>('/api/gmail/sync', {
        method: 'POST',
      });
      setLastReport(res.syncReport);
      await loadInbox();
      await onSynced();
      onToast(
        `Scanned ${res.syncReport.scannedCount} emails: kept ${res.syncReport.keptCareerEmails.length}, filtered ${res.syncReport.excludedNoiseCount} noise.`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gmail sync failed', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleDisconnect = async () => {
    try {
      await apiFetch('/api/gmail/disconnect?purgeEmails=true', { method: 'DELETE' });
      setConnection(null);
      setEmails([]);
      setSelectedEmail(null);
      setLastReport(null);
      onToast('Disconnected Gmail and cleared stored tokens.', 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to disconnect', 'error');
    }
  };

  const handleTestIncomingEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setSimResult(null);
    try {
      const res = await apiFetch<{ syncReport: SyncReport }>('/api/gmail/simulate', {
        method: 'POST',
        body: JSON.stringify({
          senderName: simSenderName,
          senderEmail: simSenderEmail,
          subject: simSubject,
          bodyText: simBody,
          persistIfCareer: true,
        }),
      });
      if (res.syncReport.excludedNoiseCount > 0) {
        const sample = res.syncReport.excludedSamples[0];
        setSimResult(
          `BLOCKED AS NOISE: "${sample?.reason || 'Excluded non-career email'}"`
        );
      } else if (res.syncReport.keptCareerEmails.length > 0) {
        const kept = res.syncReport.keptCareerEmails[0];
        setSimResult(
          `CLASSIFIED AS ${kept.category}${
            kept.status_applied_to_app
              ? ` • Updated tracker to "${kept.status_applied_to_app}"`
              : ''
          }`
        );
        await loadInbox();
        await onSynced();
      }
    } catch (err) {
      setSimResult(err instanceof Error ? err.message : 'Simulation failed');
    }
  };

  const loadPreset = (preset: 'promo' | 'otp' | 'interview' | 'offer') => {
    setSimResult(null);
    if (preset === 'promo') {
      setSimSenderName('Flipkart Big Billion');
      setSimSenderEmail('offers@flipkart.com');
      setSimSubject('Flash Sale: Flat 70% OFF on Laptops!');
      setSimBody('Shop now during our Mega Sale with promo code TECH70. Unsubscribe anytime.');
    } else if (preset === 'otp') {
      setSimSenderName('Google Accounts');
      setSimSenderEmail('no-reply@accounts.google.com');
      setSimSubject('Your verification code is 819204');
      setSimBody('Use this one-time password (OTP) to sign in to your account.');
    } else if (preset === 'interview') {
      setSimSenderName('Unstop Recruiting');
      setSimSenderEmail('careers@unstop.com');
      setSimSubject('Interview Invitation — Software Developer Internship');
      setSimBody(
        'Hi! You passed the OA. Please pick a slot via Calendly for your next round technical interview invitation.'
      );
    } else {
      setSimSenderName('Internshala Talent');
      setSimSenderEmail('offers@internshala.com');
      setSimSubject('Offer Letter: Full Stack Intern');
      setSimBody(
        'Congratulations, you have been selected! We are pleased to offer you the Full Stack Intern position.'
      );
    }
  };

  const handleSelectEmail = (email: FilteredEmail) => {
    setSelectedEmail(email);
    if (!email.is_read) {
      setEmails((prev) => prev.map((e) => (e.id === email.id ? { ...e, is_read: true } : e)));
      void apiFetch(`/api/gmail/emails/${email.id}/read`, {
        method: 'PATCH',
        body: JSON.stringify({ is_read: true }),
      }).catch(() => {});
    }
  };

  return (
    <div className="space-y-4">
      <div className="surface-card rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
              Filtered Career Gmail
            </h2>
            {connection?.is_connected ? (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-mono bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                {connection.gmail_address} ({connection.connection_mode})
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-zinc-100 dark:bg-white/[0.04] text-zinc-500 border border-zinc-200 dark:border-white/[0.08]">
                Not Connected
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Read-only scope (<code className="font-mono text-[11px]">gmail.readonly</code>). Syncs
            OAs, interviews, offers, receipts &amp; rejections while blocking promos, OTPs &amp; digests.
          </p>
          {connection && (
            <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 pt-0.5 tabular-nums">
              Scanned: {connection.total_scanned_count} • Kept: {emails.length} • Noise blocked:{' '}
              <span className="text-rose-500 dark:text-rose-400">
                {connection.total_filtered_noise_count}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!connection?.is_connected ? (
            <button
              type="button"
              disabled={syncing}
              onClick={handleConnectGmail}
              className="px-3.5 py-2 rounded-lg btn-primary text-xs inline-flex items-center gap-1.5"
            >
              <Mail className="w-3.5 h-3.5" />
              {oauthConfigured ? 'Connect Google Gmail' : 'Connect Career Gmail (Sandbox)'}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setShowTester(!showTester)}
                className="px-3 py-1.5 rounded-lg btn-secondary text-xs inline-flex items-center gap-1.5"
              >
                <FlaskConical className="w-3.5 h-3.5" />
                Test Classifier
              </button>
              <button
                type="button"
                disabled={syncing}
                onClick={handleSyncNow}
                className="px-3.5 py-1.5 rounded-lg btn-primary text-xs inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                Sync Inbox
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                className="px-3 py-1.5 rounded-lg btn-secondary text-xs inline-flex items-center gap-1.5 hover:text-rose-500"
              >
                <Unlink className="w-3.5 h-3.5" />
                Disconnect
              </button>
            </>
          )}
        </div>
      </div>

      {lastReport && lastReport.excludedSamples.length > 0 && (
        <div className="surface-card rounded-xl p-3.5 space-y-2">
          <div className="text-xs font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Sync Audit: Kept {lastReport.keptCareerEmails.length} career updates • Filtered{' '}
            {lastReport.excludedNoiseCount} non-career emails
          </div>
          <div className="flex flex-wrap gap-1.5">
            {lastReport.excludedSamples.map((ex, i) => (
              <span
                key={i}
                title={ex.reason}
                className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-white/[0.04] border border-zinc-200 dark:border-white/[0.08] text-[11px] text-zinc-500 dark:text-zinc-400"
              >
                <span className="text-rose-500 font-mono">Blocked:</span> {ex.subject.slice(0, 36)}
                {ex.subject.length > 36 ? '…' : ''}
              </span>
            ))}
          </div>
        </div>
      )}

      {showTester && (
        <form onSubmit={handleTestIncomingEmail} className="surface-card rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Email Classifier Sandbox
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => loadPreset('promo')}
                className="px-2 py-1 rounded btn-secondary text-[11px]"
              >
                Promo Noise
              </button>
              <button
                type="button"
                onClick={() => loadPreset('otp')}
                className="px-2 py-1 rounded btn-secondary text-[11px]"
              >
                2FA OTP
              </button>
              <button
                type="button"
                onClick={() => loadPreset('interview')}
                className="px-2 py-1 rounded btn-secondary text-[11px]"
              >
                Interview Invite
              </button>
              <button
                type="button"
                onClick={() => loadPreset('offer')}
                className="px-2 py-1 rounded btn-secondary text-[11px]"
              >
                Offer Letter
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              value={simSenderName}
              onChange={(e) => setSimSenderName(e.target.value)}
              placeholder="Sender Name"
              className="px-3 py-1.5 rounded-lg input-field text-xs"
            />
            <input
              value={simSenderEmail}
              onChange={(e) => setSimSenderEmail(e.target.value)}
              placeholder="Sender Email"
              className="px-3 py-1.5 rounded-lg input-field text-xs"
            />
            <input
              value={simSubject}
              onChange={(e) => setSimSubject(e.target.value)}
              placeholder="Subject"
              className="px-3 py-1.5 rounded-lg input-field text-xs"
            />
          </div>
          <textarea
            rows={2}
            value={simBody}
            onChange={(e) => setSimBody(e.target.value)}
            placeholder="Email body text..."
            className="w-full px-3 py-1.5 rounded-lg input-field text-xs"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            {simResult ? (
              <div
                className={`text-xs font-mono flex items-center gap-1.5 ${
                  simResult.startsWith('BLOCKED')
                    ? 'text-rose-500 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                {simResult}
              </div>
            ) : (
              <span className="text-[11px] text-zinc-500">
                Tests Stage-1 noise gate + Stage-2 intent classifier
              </span>
            )}
            <button type="submit" className="px-3.5 py-1.5 rounded-lg btn-primary text-xs">
              Run Classifier
            </button>
          </div>
        </form>
      )}

      {!connection?.is_connected && emails.length === 0 ? (
        <div className="surface-card rounded-xl p-12 text-center space-y-3">
          <Mail className="w-8 h-8 text-zinc-400 mx-auto" />
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Connect Gmail for Noise-Free Tracking
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto leading-relaxed">
            RoleSync reads only verified recruitment threads—coding assessments, interview invites,
            offers, and rejections—and syncs status directly to your Kanban board.
          </p>
          <button
            type="button"
            onClick={handleConnectGmail}
            className="px-4 py-2 rounded-lg btn-primary text-xs inline-flex items-center gap-1.5"
          >
            <Mail className="w-3.5 h-3.5" />
            {oauthConfigured ? 'Authorize Gmail Read-Only' : 'Launch Sandbox Inbox'}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {CATEGORY_FILTERS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => setCategory(c.value)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                    category === c.value ? 'btn-primary' : 'btn-secondary'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void loadInbox();
              }}
              className="relative w-full sm:w-60"
            >
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company or subject..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg input-field text-xs"
              />
            </form>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 surface-card rounded-xl p-1.5 space-y-1 max-h-[560px] overflow-y-auto">
              {loading ? (
                <div className="p-8 text-center text-xs text-zinc-500">Loading inbox...</div>
              ) : emails.length === 0 ? (
                <div className="p-8 text-center text-xs text-zinc-500">
                  No career emails match this filter.
                </div>
              ) : (
                emails.map((email) => (
                  <button
                    key={email.id}
                    type="button"
                    onClick={() => handleSelectEmail(email)}
                    className={`w-full text-left p-3 rounded-lg border transition-colors space-y-1 ${
                      selectedEmail?.id === email.id
                        ? 'bg-zinc-100 dark:bg-[#16161B] border-zinc-300 dark:border-white/[0.14]'
                        : 'border-transparent hover:bg-zinc-50 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {!email.is_read && (
                          <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0" />
                        )}
                        <EmailCategoryPill category={email.category} />
                      </div>
                      <span className="text-[10px] font-mono text-zinc-400">
                        {new Date(email.received_at).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 line-clamp-1">
                      {email.subject}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                      <span className="truncate">{email.sender_name || email.sender_email}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        {email.deadline_label && (
                          <span className="text-amber-600 dark:text-amber-400 font-mono text-[10px]">
                            <Clock className="w-2.5 h-2.5 inline mr-0.5" />
                            Due
                          </span>
                        )}
                        {email.linked_application_id && (
                          <span className="text-emerald-600 dark:text-emerald-400 font-mono inline-flex items-center gap-1">
                            <Link2 className="w-3 h-3" /> Linked
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>

            <div className="lg:col-span-7 surface-card rounded-xl p-5">
              {selectedEmail ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 dark:border-white/[0.08] pb-3">
                    <div className="flex items-center gap-2">
                      <EmailCategoryPill category={selectedEmail.category} />
                      <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                        {Math.round(Number(selectedEmail.confidence) * 100)}% confidence
                      </span>
                    </div>
                    <span className="text-xs font-mono text-zinc-400">
                      {new Date(selectedEmail.received_at).toLocaleString()}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {selectedEmail.subject}
                      </h3>
                      <div className="text-xs text-zinc-500 mt-0.5">
                        From: {selectedEmail.sender_name} &lt;{selectedEmail.sender_email}&gt;
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {selectedEmail.action_link && (
                        <a
                          href={selectedEmail.action_link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1 rounded-lg btn-primary text-[11px] inline-flex items-center gap-1"
                        >
                          Action Link ↗
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      <a
                        href={`https://mail.google.com/mail/u/0/#inbox/${selectedEmail.thread_id || selectedEmail.gmail_message_id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg btn-secondary text-[11px] inline-flex items-center gap-1"
                      >
                        Open Thread in Gmail ↗
                      </a>
                    </div>
                  </div>

                  {selectedEmail.extracted_deadline && (
                    <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-amber-600 dark:text-amber-400 inline-flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        {selectedEmail.deadline_label || 'Action Deadline Detected'}
                      </span>
                      <span className="font-mono text-[11px] text-zinc-700 dark:text-zinc-300 tabular-nums">
                        Due {new Date(selectedEmail.extracted_deadline).toLocaleString()}
                      </span>
                    </div>
                  )}

                  {selectedEmail.linked_application_id ? (
                    <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 p-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          Matched Application
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-900 dark:text-zinc-100 font-medium">
                          <span>{selectedEmail.app_company}</span>
                          <span>— {selectedEmail.app_role}</span>
                          {selectedEmail.app_platform && (
                            <PlatformBadge platform={selectedEmail.app_platform} />
                          )}
                          {selectedEmail.app_status && (
                            <StatusPill status={selectedEmail.app_status} />
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenApplication(selectedEmail.linked_application_id!)}
                        className="px-3 py-1.5 rounded-lg btn-secondary text-xs"
                      >
                        Open Drawer
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-lg bg-zinc-50 dark:bg-[#09090B] border border-zinc-200 dark:border-white/[0.08] p-3 text-xs text-zinc-500">
                      Company: <strong className="text-zinc-800 dark:text-zinc-200">{selectedEmail.detected_company || 'Unknown'}</strong> • {selectedEmail.classification_reason}
                    </div>
                  )}

                  <div className="rounded-lg bg-zinc-50 dark:bg-[#09090B] border border-zinc-200 dark:border-white/[0.08] p-4 text-xs text-zinc-700 dark:text-zinc-300 whitespace-pre-line leading-relaxed min-h-[180px]">
                    {selectedEmail.body_text}
                  </div>
                </div>
              ) : (
                <div className="h-full min-h-[280px] flex items-center justify-center text-xs text-zinc-500">
                  Select a career email to inspect its thread and linked application.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
