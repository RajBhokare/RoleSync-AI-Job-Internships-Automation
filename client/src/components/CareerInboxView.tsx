import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FlaskConical,
  Link2,
  Mail,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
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
  { value: 'OA_ASSESSMENT', label: 'OA / Coding Test' },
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

  // Interactive classifier tester / simulator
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
        `Connected Career Gmail! Synced ${res.syncReport.keptCareerEmails.length} career updates, excluded ${res.syncReport.excludedNoiseCount} noise emails.`,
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
        `Scanned ${res.syncReport.scannedCount} emails: kept ${res.syncReport.keptCareerEmails.length} career emails, filtered ${res.syncReport.excludedNoiseCount} promos/OTPs.`,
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
      onToast('Disconnected Gmail and purged stored career email tokens.', 'info');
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
          `BLOCKED AS NOISE: "${sample?.reason || 'Excluded non-career email'}" — Never stored in Career Inbox.`
        );
      } else if (res.syncReport.keptCareerEmails.length > 0) {
        const kept = res.syncReport.keptCareerEmails[0];
        setSimResult(
          `KEPT & CLASSIFIED AS ${kept.category}${
            kept.status_applied_to_app
              ? ` • Auto-synced application to "${kept.status_applied_to_app}"!`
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
      setSimSenderName('Razorpay Recruiting');
      setSimSenderEmail('careers@razorpay.com');
      setSimSubject('Interview Invitation — Software Engineering Intern at Razorpay');
      setSimBody(
        'Hi! You passed the OA. Please pick a slot via Calendly for your next round technical interview invitation.'
      );
    } else {
      setSimSenderName('Postman Talent');
      setSimSenderEmail('offers@postman.com');
      setSimSubject('Offer Letter: Backend Platform Intern at Postman');
      setSimBody(
        'Congratulations, you have been selected! We are pleased to offer you the Backend Platform Intern position.'
      );
    }
  };

  return (
    <div className="space-y-4">
      {/* Privacy & Connection Header */}
      <div className="glass-card rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Noise-Free Filtered Career Gmail
            </h2>
            {connection?.is_connected ? (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                Connected ({connection.gmail_address}) • {connection.connection_mode.toUpperCase()}
              </span>
            ) : (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-800 text-slate-300 border border-white/10">
                Not Connected
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Scope: <code className="text-indigo-300">gmail.readonly</code> • Strictly ingests OA invites, interviews, offers, receipts &amp; rejections while discarding promos, OTPs, newsletters &amp; social alerts.
          </p>
          {connection && (
            <div className="text-[11px] text-slate-300 font-mono pt-0.5">
              Scanned: {connection.total_scanned_count} • Career Kept: {emails.length} • Noise Excluded:{' '}
              <span className="text-rose-300">{connection.total_filtered_noise_count}</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!connection?.is_connected ? (
            <button
              type="button"
              disabled={syncing}
              onClick={handleConnectGmail}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-500 to-emerald-500 hover:from-indigo-400 hover:to-emerald-400 text-white text-xs font-semibold inline-flex items-center gap-2 shadow-lg shadow-indigo-500/20"
            >
              <Mail className="w-4 h-4" />
              {oauthConfigured
                ? 'Connect Google Gmail (OAuth)'
                : 'Connect Career Gmail (Sandbox Sync)'}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setShowTester(!showTester)}
                className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-indigo-200 inline-flex items-center gap-1.5"
              >
                <FlaskConical className="w-3.5 h-3.5" />
                Test Email Classifier
              </button>
              <button
                type="button"
                disabled={syncing}
                onClick={handleSyncNow}
                className="px-3.5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                Sync Career Inbox
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                className="px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Unlink className="w-3.5 h-3.5" />
                Disconnect
              </button>
            </>
          )}
        </div>
      </div>

      {/* Latest Sync Noise-Exclusion Report */}
      {lastReport && lastReport.excludedSamples.length > 0 && (
        <div className="glass-card rounded-2xl p-4 border-emerald-500/25 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              Latest Sync Audit: Kept {lastReport.keptCareerEmails.length} Career Updates &amp; Strictly Filtered Out{' '}
              {lastReport.excludedNoiseCount} Non-Career Emails ({lastReport.applicationsUpdated} Dashboard Statuses Auto-Updated)
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {lastReport.excludedSamples.map((ex, i) => (
              <span
                key={i}
                title={ex.reason}
                className="px-2.5 py-1 rounded-lg bg-slate-950/70 border border-white/10 text-[11px] text-slate-400"
              >
                <span className="text-rose-300 font-semibold">Filtered:</span> {ex.subject.slice(0, 38)}
                {ex.subject.length > 38 ? '…' : ''}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Live Classifier Simulator */}
      {showTester && (
        <form
          onSubmit={handleTestIncomingEmail}
          className="glass-card rounded-2xl p-5 border-indigo-500/30 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-400" />
              Test Strict Career-Only Classifier &amp; Auto-Status Sync
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => loadPreset('promo')}
                className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-200 text-[11px]"
              >
                Preset: Promo Noise
              </button>
              <button
                type="button"
                onClick={() => loadPreset('otp')}
                className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-200 text-[11px]"
              >
                Preset: 2FA OTP
              </button>
              <button
                type="button"
                onClick={() => loadPreset('interview')}
                className="px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-200 text-[11px]"
              >
                Preset: Interview Invite
              </button>
              <button
                type="button"
                onClick={() => loadPreset('offer')}
                className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-[11px]"
              >
                Preset: Offer Letter
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              value={simSenderName}
              onChange={(e) => setSimSenderName(e.target.value)}
              placeholder="Sender Name"
              className="px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
            />
            <input
              value={simSenderEmail}
              onChange={(e) => setSimSenderEmail(e.target.value)}
              placeholder="Sender Email"
              className="px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
            />
            <input
              value={simSubject}
              onChange={(e) => setSimSubject(e.target.value)}
              placeholder="Subject"
              className="px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
            />
          </div>
          <textarea
            rows={2}
            value={simBody}
            onChange={(e) => setSimBody(e.target.value)}
            placeholder="Email body text..."
            className="w-full px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            {simResult ? (
              <div
                className={`text-xs font-semibold flex items-center gap-1.5 ${
                  simResult.startsWith('BLOCKED') ? 'text-rose-300' : 'text-emerald-300'
                }`}
              >
                <ShieldAlert className="w-4 h-4" />
                {simResult}
              </div>
            ) : (
              <span className="text-[11px] text-slate-400">
                Runs through Stage-1 Noise Gate + Stage-2 Intent Classifier
              </span>
            )}
            <button
              type="submit"
              className="px-4 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold"
            >
              Run Classifier &amp; Sync
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar + Two-Pane Career Inbox */}
      {!connection?.is_connected && emails.length === 0 ? (
        <div className="glass-card rounded-2xl p-12 text-center space-y-3">
          <Mail className="w-10 h-10 text-indigo-400 mx-auto opacity-85" />
          <h3 className="text-base font-bold text-white">Connect Your Inbox for Noise-Free Tracking</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
            ApplyPulse uses read-only access to identify coding tests, interview invites, offer letters, and rejections — automatically advancing your Kanban cards while leaving personal &amp; promo emails untouched.
          </p>
          <button
            type="button"
            onClick={handleConnectGmail}
            className="px-5 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold inline-flex items-center gap-2"
          >
            <Mail className="w-4 h-4" />
            {oauthConfigured ? 'Authorize Gmail Read-Only' : 'Launch Sandbox Career Gmail'}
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
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                    category === c.value
                      ? 'bg-indigo-500 text-white border-indigo-400'
                      : 'bg-slate-900/60 text-slate-400 border-white/10 hover:text-white'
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
              className="relative w-full sm:w-64"
            >
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company or subject..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
              />
            </form>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Email List */}
            <div className="lg:col-span-5 glass-card rounded-2xl p-2 space-y-1.5 max-h-[560px] overflow-y-auto">
              {loading ? (
                <div className="p-8 text-center text-xs text-slate-400">Loading career emails...</div>
              ) : emails.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  No career emails match the selected filter.
                </div>
              ) : (
                emails.map((email) => (
                  <button
                    key={email.id}
                    type="button"
                    onClick={() => setSelectedEmail(email)}
                    className={`w-full text-left p-3.5 rounded-xl border transition space-y-1.5 ${
                      selectedEmail?.id === email.id
                        ? 'bg-indigo-500/15 border-indigo-400/40'
                        : 'bg-slate-950/40 border-transparent hover:bg-white/5 hover:border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <EmailCategoryPill category={email.category} />
                      <span className="text-[10px] text-slate-400">
                        {new Date(email.received_at).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-white line-clamp-1">{email.subject}</div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span className="truncate">{email.sender_name || email.sender_email}</span>
                      {email.linked_application_id && (
                        <span className="text-emerald-300 font-semibold shrink-0 inline-flex items-center gap-1">
                          <Link2 className="w-3 h-3" /> Linked
                        </span>
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>

            {/* Email Reading Pane */}
            <div className="lg:col-span-7 glass-card rounded-2xl p-5">
              {selectedEmail ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                    <div className="flex items-center gap-2">
                      <EmailCategoryPill category={selectedEmail.category} />
                      <span className="text-[11px] font-mono text-slate-400">
                        Confidence {Math.round(Number(selectedEmail.confidence) * 100)}%
                      </span>
                    </div>
                    <span className="text-xs text-slate-400">
                      {new Date(selectedEmail.received_at).toLocaleString()}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-white">{selectedEmail.subject}</h3>
                    <div className="text-xs text-slate-400 mt-1">
                      From: <span className="text-slate-200">{selectedEmail.sender_name}</span> &lt;
                      {selectedEmail.sender_email}&gt;
                    </div>
                  </div>

                  {/* Linked Application Card */}
                  {selectedEmail.linked_application_id ? (
                    <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="text-[11px] font-semibold text-emerald-300">
                          Linked Dashboard Application
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-white font-semibold">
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
                        className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 text-emerald-200 text-xs font-semibold"
                      >
                        Open Application Drawer
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-slate-950/60 border border-white/10 p-3 text-xs text-slate-400">
                      Detected Company: <strong className="text-slate-200">{selectedEmail.detected_company || 'Unknown'}</strong> • {selectedEmail.classification_reason}
                    </div>
                  )}

                  <div className="rounded-xl bg-slate-950/60 border border-white/10 p-4 text-xs text-slate-200 whitespace-pre-line leading-relaxed min-h-[180px]">
                    {selectedEmail.body_text}
                  </div>
                </div>
              ) : (
                <div className="h-full min-h-[280px] flex items-center justify-center text-xs text-slate-400">
                  Select a filtered career email to inspect content and linked application status.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
