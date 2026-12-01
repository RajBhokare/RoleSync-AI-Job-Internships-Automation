import { useRef, useState } from 'react';
import { BookMarked, Download, Plus, Save, Shield, Star, UploadCloud, User as UserIcon, X } from 'lucide-react';
import { apiFetch, getResumeDownloadUrl } from '../lib/api';
import type { ProfileOpportunityType, User, UserProfile, WorkMode } from '../types';
import { QaVaultSection } from './QaVaultSection';

interface SettingsProfileViewProps {
  user: User;
  profile: UserProfile;
  onUpdated: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function SettingsProfileView({
  user,
  profile,
  onUpdated,
  onToast,
}: SettingsProfileViewProps) {
  const [sectionTab, setSectionTab] = useState<'profile' | 'qa-vault'>('profile');
  const [fullName, setFullName] = useState(user.full_name);
  const [degree, setDegree] = useState(profile.degree);
  const [branch, setBranch] = useState(profile.branch);
  const [currentYear, setCurrentYear] = useState(profile.current_year);
  const [graduationYear, setGraduationYear] = useState(profile.graduation_year);
  const [cgpa, setCgpa] = useState(Number(profile.cgpa));
  const [hasActiveBacklogs, setHasActiveBacklogs] = useState(profile.has_active_backlogs);
  const [skills, setSkills] = useState<string[]>(profile.skills || []);
  const [skillInput, setSkillInput] = useState('');
  const [githubUrl, setGithubUrl] = useState(profile.github_url || '');
  const [linkedinUrl, setLinkedinUrl] = useState(profile.linkedin_url || '');
  const [portfolioUrl, setPortfolioUrl] = useState(profile.portfolio_url || '');
  const [opportunityType, setOpportunityType] = useState<ProfileOpportunityType>(
    profile.opportunity_type
  );
  const [workModes, setWorkModes] = useState<WorkMode[]>(profile.work_modes || ['Remote']);
  const [minStipend, setMinStipend] = useState(profile.min_stipend_monthly);
  const [threshold, setThreshold] = useState(profile.auto_apply_threshold);
  const [watchlist, setWatchlist] = useState<string[]>(profile.watchlist_companies || []);
  const [watchlistInput, setWatchlistInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          full_name: fullName,
          degree,
          branch,
          current_year: currentYear,
          graduation_year: graduationYear,
          cgpa,
          has_active_backlogs: hasActiveBacklogs,
          skills,
          github_url: githubUrl,
          linkedin_url: linkedinUrl,
          portfolio_url: portfolioUrl,
          opportunity_type: opportunityType,
          work_modes: workModes,
          min_stipend_monthly: minStipend,
          auto_apply_threshold: threshold,
          watchlist_companies: watchlist,
        }),
      });
      await onUpdated();
      onToast('Profile saved. Eligibility scores updated.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResumeUpload = async (file: File) => {
    setUploading(true);
    try {
      const form = new FormData();
      form.append('resume', file);
      const res = await apiFetch<{ extracted: { skills?: string[] } }>('/api/profile/resume', {
        method: 'POST',
        body: form,
      });
      if (res.extracted.skills?.length) {
        setSkills((prev) => Array.from(new Set([...prev, ...res.extracted.skills!])));
      }
      await onUpdated();
      onToast('Resume uploaded and parsed into profile.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  const toggleMode = (mode: WorkMode) => {
    setWorkModes((prev) =>
      prev.includes(mode) ? (prev.length > 1 ? prev.filter((m) => m !== mode) : prev) : [...prev, mode]
    );
  };

  return (
    <div className="space-y-4">
      <div className="inline-flex p-0.5 rounded-lg bg-zinc-100 dark:bg-white/[0.04] border border-zinc-200 dark:border-white/[0.08]">
        <button
          type="button"
          onClick={() => setSectionTab('profile')}
          className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
            sectionTab === 'profile'
              ? 'bg-white dark:bg-[#16161B] text-zinc-900 dark:text-zinc-100 shadow-sm'
              : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
          }`}
        >
          <UserIcon className="w-3.5 h-3.5" />
          Profile &amp; Eligibility Rules
        </button>
        <button
          type="button"
          onClick={() => setSectionTab('qa-vault')}
          className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
            sectionTab === 'qa-vault'
              ? 'bg-white dark:bg-[#16161B] text-zinc-900 dark:text-zinc-100 shadow-sm'
              : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
          }`}
        >
          <BookMarked className="w-3.5 h-3.5" />
          Q&amp;A Memory Vault
        </button>
      </div>

      {sectionTab === 'qa-vault' ? (
        <QaVaultSection onToast={onToast} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <form onSubmit={handleSave} className="lg:col-span-8 surface-card rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-zinc-200 dark:border-white/[0.08] pb-3.5">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Academic Profile &amp; Matching Rules
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Updates recalculate match scores across all active opportunities.
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-3.5 py-2 rounded-lg btn-primary text-xs inline-flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Full Name
            </label>
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg input-field text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Degree &amp; Branch
            </label>
            <div className="grid grid-cols-3 gap-2">
              <input
                value={degree}
                onChange={(e) => setDegree(e.target.value)}
                className="px-3 py-1.5 rounded-lg input-field text-xs"
              />
              <input
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="col-span-2 px-3 py-1.5 rounded-lg input-field text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Year
              </label>
              <input
                value={currentYear}
                onChange={(e) => setCurrentYear(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg input-field text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Batch
              </label>
              <input
                type="number"
                value={graduationYear}
                onChange={(e) => setGraduationYear(Number(e.target.value))}
                className="w-full px-3 py-1.5 rounded-lg input-field text-xs font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                CGPA
              </label>
              <input
                type="number"
                step="0.01"
                value={cgpa}
                onChange={(e) => setCgpa(Number(e.target.value))}
                className="w-full px-3 py-1.5 rounded-lg input-field text-xs font-mono tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Active Backlogs
            </label>
            <div className="grid grid-cols-2 gap-2">
              {[false, true].map((val) => (
                <button
                  key={String(val)}
                  type="button"
                  onClick={() => setHasActiveBacklogs(val)}
                  className={`py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                    hasActiveBacklogs === val
                      ? val
                        ? 'bg-rose-500/10 border-rose-500/30 text-rose-500'
                        : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                      : 'btn-secondary'
                  }`}
                >
                  {val ? 'Active' : 'None'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
            Verified Skills
          </label>
          <div className="flex gap-2 mb-2">
            <input
              value={skillInput}
              onChange={(e) => setSkillInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (skillInput.trim()) {
                    setSkills(Array.from(new Set([...skills, skillInput.trim()])));
                    setSkillInput('');
                  }
                }
              }}
              placeholder="Add skill & press Enter..."
              className="flex-1 px-3 py-1.5 rounded-lg input-field text-xs"
            />
            <button
              type="button"
              onClick={() => {
                if (skillInput.trim()) {
                  setSkills(Array.from(new Set([...skills, skillInput.trim()])));
                  setSkillInput('');
                }
              }}
              className="px-3 py-1.5 rounded-lg btn-secondary text-xs inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {skills.map((s) => (
              <span
                key={s}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-800 dark:text-zinc-200"
              >
                {s}
                <button type="button" onClick={() => setSkills(skills.filter((x) => x !== s))}>
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Opportunity Type
            </label>
            <select
              value={opportunityType}
              onChange={(e) => setOpportunityType(e.target.value as ProfileOpportunityType)}
              className="w-full px-3 py-1.5 rounded-lg input-field text-xs"
            >
              <option value="Internship">Internship</option>
              <option value="Full-Time">Full-Time</option>
              <option value="Both">Both</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Work Modes
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(['Remote', 'Hybrid', 'On-Site'] as const).map((wm) => (
                <button
                  key={wm}
                  type="button"
                  onClick={() => toggleMode(wm)}
                  className={`py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                    workModes.includes(wm) ? 'btn-primary' : 'btn-secondary'
                  }`}
                >
                  {wm}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Min Stipend (₹ / month)
            </label>
            <input
              type="number"
              value={minStipend}
              onChange={(e) => setMinStipend(Number(e.target.value))}
              className="w-full px-3 py-1.5 rounded-lg input-field text-xs font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Auto-Apply Threshold ({threshold}%)
            </label>
            <input
              type="range"
              min={65}
              max={95}
              step={5}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="w-full accent-zinc-900 dark:accent-zinc-100 mt-2"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input
            value={githubUrl}
            onChange={(e) => setGithubUrl(e.target.value)}
            placeholder="GitHub URL"
            className="px-3 py-1.5 rounded-lg input-field text-xs"
          />
          <input
            value={linkedinUrl}
            onChange={(e) => setLinkedinUrl(e.target.value)}
            placeholder="LinkedIn URL"
            className="px-3 py-1.5 rounded-lg input-field text-xs"
          />
          <input
            value={portfolioUrl}
            onChange={(e) => setPortfolioUrl(e.target.value)}
            placeholder="Portfolio URL"
            className="px-3 py-1.5 rounded-lg input-field text-xs"
          />
        </div>
      </form>

      <div className="lg:col-span-4 space-y-4">
        <div className="surface-card rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Resume Document
          </h3>
          <div className="rounded-lg bg-zinc-50 dark:bg-[#09090B] border border-zinc-200 dark:border-white/[0.08] p-3 text-xs space-y-1">
            <div className="font-medium text-zinc-900 dark:text-zinc-100">
              {profile.resume_filename || 'No resume uploaded'}
            </div>
            <div className="font-mono text-[11px] text-zinc-500">
              Version v{profile.resume_version}
            </div>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.docx,.txt"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleResumeUpload(f);
            }}
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="flex-1 py-2 px-3 rounded-lg btn-secondary text-xs inline-flex items-center justify-center gap-1.5"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              {uploading ? 'Parsing...' : 'Upload New'}
            </button>
            {profile.resume_storage_path && (
              <a
                href={getResumeDownloadUrl()}
                className="py-2 px-3 rounded-lg btn-secondary text-xs inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </a>
            )}
          </div>
        </div>

        <div className="surface-card rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            <Star className="w-3.5 h-3.5 text-amber-400" />
            Company Watchlist (+8 Priority Boost)
          </div>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
            Pin target companies to automatically boost their match score and rank them first in your feed.
          </p>
          <div className="flex gap-1.5">
            <input
              value={watchlistInput}
              onChange={(e) => setWatchlistInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && watchlistInput.trim()) {
                  e.preventDefault();
                  const next = Array.from(new Set([...watchlist, watchlistInput.trim()]));
                  setWatchlist(next);
                  setWatchlistInput('');
                  void apiFetch('/api/profile/watchlist', {
                    method: 'PUT',
                    body: JSON.stringify({ watchlist_companies: next }),
                  })
                    .then(() => onUpdated())
                    .catch(() => {});
                }
              }}
              placeholder="e.g. Stripe, Postman, Razorpay"
              className="flex-1 px-2.5 py-1.5 rounded-lg input-field text-xs"
            />
            <button
              type="button"
              onClick={() => {
                if (!watchlistInput.trim()) return;
                const next = Array.from(new Set([...watchlist, watchlistInput.trim()]));
                setWatchlist(next);
                setWatchlistInput('');
                void apiFetch('/api/profile/watchlist', {
                  method: 'PUT',
                  body: JSON.stringify({ watchlist_companies: next }),
                })
                  .then(() => onUpdated())
                  .catch(() => {});
              }}
              className="px-2.5 py-1.5 rounded-lg btn-secondary text-xs"
            >
              Add
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {watchlist.map((comp) => (
              <span
                key={comp}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-500/10 border border-indigo-500/20 text-xs text-indigo-400"
              >
                {comp}
                <button
                  type="button"
                  onClick={() => {
                    const next = watchlist.filter((x) => x !== comp);
                    setWatchlist(next);
                    void apiFetch('/api/profile/watchlist', {
                      method: 'PUT',
                      body: JSON.stringify({ watchlist_companies: next }),
                    })
                      .then(() => onUpdated())
                      .catch(() => {});
                  }}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        </div>

        <div className="surface-card rounded-xl p-5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            <Shield className="w-3.5 h-3.5 text-emerald-500" />
            Workspace Isolation
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
            Your applications, resume files, and OAuth tokens are isolated strictly to your RoleSync account.
          </p>
          <div className="text-[11px] font-mono text-zinc-500 bg-zinc-50 dark:bg-[#09090B] border border-zinc-200 dark:border-white/[0.08] rounded-lg p-2 break-all">
            ID: {user.id}
          </div>
        </div>
      </div>
    </div>
      )}
    </div>
  );
}
