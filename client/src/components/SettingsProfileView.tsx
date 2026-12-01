import { useRef, useState } from 'react';
import { Download, Plus, Save, Shield, UploadCloud, X } from 'lucide-react';
import { apiFetch, getResumeDownloadUrl } from '../lib/api';
import type { ProfileOpportunityType, User, UserProfile, WorkMode } from '../types';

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
  const [minCtc, setMinCtc] = useState(profile.min_ctc_annual);
  const [threshold, setThreshold] = useState(profile.auto_apply_threshold);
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
          min_ctc_annual: minCtc,
          auto_apply_threshold: threshold,
        }),
      });
      await onUpdated();
      onToast('Profile & eligibility rules saved. Feed scores recalculated!', 'success');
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
      onToast('Resume uploaded & re-parsed into profile!', 'success');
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
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <form onSubmit={handleSave} className="lg:col-span-8 glass-card rounded-2xl p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <h2 className="text-base font-bold text-white">Academic Profile &amp; Eligibility Rules</h2>
            <p className="text-xs text-slate-400">
              Changes immediately update match percentages across all 5 job platforms.
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Full Name</label>
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Degree &amp; Branch</label>
            <div className="grid grid-cols-3 gap-2">
              <input
                value={degree}
                onChange={(e) => setDegree(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
              />
              <input
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="col-span-2 px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Year</label>
              <input
                value={currentYear}
                onChange={(e) => setCurrentYear(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Grad Batch</label>
              <input
                type="number"
                value={graduationYear}
                onChange={(e) => setGraduationYear(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">CGPA</label>
              <input
                type="number"
                step="0.01"
                value={cgpa}
                onChange={(e) => setCgpa(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1">Active Backlogs</label>
            <div className="grid grid-cols-2 gap-2">
              {[false, true].map((val) => (
                <button
                  key={String(val)}
                  type="button"
                  onClick={() => setHasActiveBacklogs(val)}
                  className={`py-2 rounded-xl border text-xs font-semibold ${
                    hasActiveBacklogs === val
                      ? val
                        ? 'bg-rose-500/20 border-rose-500/40 text-rose-200'
                        : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                      : 'bg-slate-950/60 border-white/10 text-slate-400'
                  }`}
                >
                  {val ? 'Yes (Active)' : 'No Backlogs'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Skills */}
        <div>
          <label className="block text-xs text-slate-300 mb-1.5">Verified Skills</label>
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
              className="flex-1 px-3 py-1.5 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
            />
            <button
              type="button"
              onClick={() => {
                if (skillInput.trim()) {
                  setSkills(Array.from(new Set([...skills, skillInput.trim()])));
                  setSkillInput('');
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-indigo-500/20 border border-indigo-500/30 text-xs text-indigo-200 inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {skills.map((s) => (
              <span
                key={s}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-200 text-xs"
              >
                {s}
                <button
                  type="button"
                  onClick={() => setSkills(skills.filter((x) => x !== s))}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        </div>

        {/* Preferences */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Opportunity Type</label>
            <select
              value={opportunityType}
              onChange={(e) => setOpportunityType(e.target.value as ProfileOpportunityType)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
            >
              <option value="Internship">Internship</option>
              <option value="Full-Time">Full-Time</option>
              <option value="Both">Both</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Work Modes</label>
            <div className="grid grid-cols-3 gap-2">
              {(['Remote', 'Hybrid', 'On-Site'] as const).map((wm) => (
                <button
                  key={wm}
                  type="button"
                  onClick={() => toggleMode(wm)}
                  className={`py-2 rounded-xl border text-xs font-semibold ${
                    workModes.includes(wm)
                      ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                      : 'bg-slate-950/60 border-white/10 text-slate-400'
                  }`}
                >
                  {wm}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1">Min Monthly Stipend (₹)</label>
            <input
              type="number"
              value={minStipend}
              onChange={(e) => setMinStipend(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Auto-Apply Match Threshold ({threshold}%)
            </label>
            <input
              type="range"
              min={65}
              max={95}
              step={5}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="w-full accent-indigo-500 mt-2"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            value={githubUrl}
            onChange={(e) => setGithubUrl(e.target.value)}
            placeholder="GitHub URL"
            className="px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
          />
          <input
            value={linkedinUrl}
            onChange={(e) => setLinkedinUrl(e.target.value)}
            placeholder="LinkedIn URL"
            className="px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
          />
          <input
            value={portfolioUrl}
            onChange={(e) => setPortfolioUrl(e.target.value)}
            placeholder="Portfolio URL"
            className="px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
          />
        </div>
      </form>

      {/* Resume & Multi-Tenant Security Card */}
      <div className="lg:col-span-4 space-y-4">
        <div className="glass-card rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">Resume Document</h3>
          <div className="rounded-xl bg-slate-950/60 border border-white/10 p-3.5 text-xs space-y-1">
            <div className="font-semibold text-white">
              {profile.resume_filename || 'No resume uploaded yet'}
            </div>
            <div className="text-slate-400">
              Version v{profile.resume_version} • Used for auto-apply payloads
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
              className="flex-1 py-2 px-3 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/30 text-indigo-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              {uploading ? 'Parsing...' : 'Upload New Resume'}
            </button>
            {profile.resume_storage_path && (
              <a
                href={getResumeDownloadUrl()}
                className="py-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </a>
            )}
          </div>
        </div>

        <div className="glass-card rounded-2xl p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Shield className="w-4 h-4 text-emerald-400" />
            Multi-Tenant RLS Isolation
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Your applications, Gmail tokens, and resume files are isolated via PostgreSQL Row-Level Security policies scoped strictly to your tenant ID.
          </p>
          <div className="text-[11px] font-mono text-slate-300 bg-slate-950/70 border border-white/10 rounded-xl p-2.5 break-all">
            Tenant UUID: {user.id}
          </div>
        </div>
      </div>
    </div>
  );
}
