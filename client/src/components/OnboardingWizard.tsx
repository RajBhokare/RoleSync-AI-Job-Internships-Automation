import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileText,
  GraduationCap,
  Plus,
  Sparkles,
  Sliders,
  UploadCloud,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type {
  AutomationMode,
  ProfileOpportunityType,
  User,
  UserProfile,
  WorkMode,
} from '../types';

interface OnboardingWizardProps {
  user: User;
  profile: UserProfile;
  onCompleted: () => Promise<void>;
}

const SUGGESTED_SKILLS = [
  'React',
  'TypeScript',
  'JavaScript',
  'Node.js',
  'PostgreSQL',
  'Python',
  'Java',
  'C++',
  'Tailwind CSS',
  'Next.js',
  'Docker',
  'AWS',
  'MongoDB',
  'REST APIs',
  'GraphQL',
  'Machine Learning',
  'LLMs',
  'UI/UX',
];

const SAMPLE_RESUME_TEXT = `PRIYA NAIR
priya.nair@nitk.edu.in | +91 98450 11223
https://github.com/priyanair-dev | https://linkedin.com/in/priya-nair-cs | https://priyanair.dev

EDUCATION
National Institute of Technology, B.Tech in Computer Science & Engineering (2023 - 2027)
CGPA: 8.85/10

TECHNICAL SKILLS
React, TypeScript, JavaScript, Node.js, Express.js, PostgreSQL, Python, Tailwind CSS, Docker, Git, REST APIs, Data Structures & Algorithms

PROJECTS
Realtime Job Sync Dashboard
• Built full-stack analytics console using React, TypeScript, Node.js, and PostgreSQL with automated cron ingestion.
CloudDeploy CLI
• Containerized microservice orchestrator built with Docker, Node.js, and REST APIs.

EXPERIENCE
Software Engineering Intern @ VelocityCloud (May 2026 - July 2026)
• Reduced API p95 latency by 35% and shipped modular React TypeScript components.
`;

export function OnboardingWizard({ user, profile, onCompleted }: OnboardingWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [fullName, setFullName] = useState(user.full_name || '');
  const [degree, setDegree] = useState(profile.degree || 'B.Tech');
  const [branch, setBranch] = useState(profile.branch || 'Computer Science & Engineering');
  const [currentYear, setCurrentYear] = useState(profile.current_year || '3rd Year');
  const [graduationYear, setGraduationYear] = useState(profile.graduation_year || 2027);
  const [cgpa, setCgpa] = useState(Number(profile.cgpa || 8.0));
  const [hasActiveBacklogs, setHasActiveBacklogs] = useState(Boolean(profile.has_active_backlogs));
  const [skills, setSkills] = useState<string[]>(profile.skills || []);
  const [skillInput, setSkillInput] = useState('');
  const [githubUrl, setGithubUrl] = useState(profile.github_url || '');
  const [linkedinUrl, setLinkedinUrl] = useState(profile.linkedin_url || '');
  const [portfolioUrl, setPortfolioUrl] = useState(profile.portfolio_url || '');

  const [opportunityType, setOpportunityType] = useState<ProfileOpportunityType>(
    profile.opportunity_type || 'Both'
  );
  const [workModes, setWorkModes] = useState<WorkMode[]>(
    profile.work_modes?.length ? profile.work_modes : ['Remote', 'Hybrid']
  );
  const [targetRoles, setTargetRoles] = useState<string[]>(
    profile.target_roles?.length
      ? profile.target_roles
      : ['Full Stack Developer', 'Software Engineer']
  );
  const [roleInput, setRoleInput] = useState('');
  const [preferredCities, setPreferredCities] = useState<string[]>(
    profile.preferred_cities?.length ? profile.preferred_cities : ['Bengaluru', 'Remote']
  );
  const [cityInput, setCityInput] = useState('');
  const [minStipend, setMinStipend] = useState(profile.min_stipend_monthly || 20000);
  const [minCtc, setMinCtc] = useState(profile.min_ctc_annual || 800000);
  const [automationMode, setAutomationMode] = useState<AutomationMode>(
    profile.automation_mode || 'auto_apply'
  );
  const [threshold, setThreshold] = useState(profile.auto_apply_threshold || 85);

  const [resumeFileName, setResumeFileName] = useState<string | null>(profile.resume_filename);
  const [parserEngine, setParserEngine] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleResumeUpload = async (file: File) => {
    setError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append('resume', file);
      const res = await apiFetch<{
        profile: UserProfile;
        extracted: {
          fullName?: string;
          degree?: string;
          branch?: string;
          currentYear?: string;
          graduationYear?: number;
          cgpa?: number;
          skills?: string[];
          githubUrl?: string;
          linkedinUrl?: string;
          portfolioUrl?: string;
          parserEngine?: string;
        };
      }>('/api/profile/resume', {
        method: 'POST',
        body: form,
      });

      setResumeFileName(res.profile.resume_filename);
      setParserEngine(res.extracted.parserEngine || 'heuristic');
      if (res.extracted.fullName) setFullName(res.extracted.fullName);
      if (res.extracted.degree) setDegree(res.extracted.degree);
      if (res.extracted.branch) setBranch(res.extracted.branch);
      if (res.extracted.currentYear) setCurrentYear(res.extracted.currentYear);
      if (res.extracted.graduationYear) setGraduationYear(res.extracted.graduationYear);
      if (res.extracted.cgpa) setCgpa(res.extracted.cgpa);
      if (res.extracted.skills?.length) {
        setSkills((prev) => Array.from(new Set([...prev, ...res.extracted.skills!])));
      }
      if (res.extracted.githubUrl) setGithubUrl(res.extracted.githubUrl);
      if (res.extracted.linkedinUrl) setLinkedinUrl(res.extracted.linkedinUrl);
      if (res.extracted.portfolioUrl) setPortfolioUrl(res.extracted.portfolioUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Resume parsing failed');
    } finally {
      setUploading(false);
    }
  };

  const handleUseSampleResume = async () => {
    const file = new File([SAMPLE_RESUME_TEXT], 'Priya_Nair_SDE_Resume.txt', {
      type: 'text/plain',
    });
    await handleResumeUpload(file);
  };

  const addSkill = (value: string) => {
    const clean = value.trim();
    if (!clean) return;
    if (!skills.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setSkills([...skills, clean]);
    }
    setSkillInput('');
  };

  const toggleWorkMode = (mode: WorkMode) => {
    setWorkModes((prev) =>
      prev.includes(mode) ? (prev.length > 1 ? prev.filter((m) => m !== mode) : prev) : [...prev, mode]
    );
  };

  const handleComplete = async () => {
    setError(null);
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
          target_roles: targetRoles,
          preferred_cities: preferredCities,
          min_stipend_monthly: minStipend,
          min_ctc_annual: minCtc,
          automation_mode: automationMode,
          auto_apply_threshold: threshold,
          complete_onboarding: true,
        }),
      });
      await onCompleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save onboarding profile');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#080C14] relative overflow-y-auto py-10 px-4 sm:px-6">
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute top-0 left-1/4 w-96 h-96 bg-indigo-600/15 blur-[130px] rounded-full" />
        <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-emerald-500/10 blur-[130px] rounded-full" />
      </div>

      <div className="relative z-10 max-w-3xl mx-auto">
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-xs font-semibold mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            Smart Onboarding Wizard
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">
            Configure Your Eligibility &amp; Auto-Apply Engine
          </h1>
          <p className="text-sm text-slate-400 mt-1.5">
            Upload your resume to auto-extract skills, confirm academic cutoffs, and choose your automation rules.
          </p>
        </div>

        {/* Stepper */}
        <div className="grid grid-cols-3 gap-3 mb-6">
          {[
            { num: 1, title: 'Resume Parser', icon: FileText },
            { num: 2, title: 'Academic & Skills', icon: GraduationCap },
            { num: 3, title: 'Preferences & Rules', icon: Sliders },
          ].map((item) => {
            const active = step === item.num;
            const done = step > item.num;
            return (
              <button
                key={item.num}
                type="button"
                onClick={() => setStep(item.num as 1 | 2 | 3)}
                className={`glass-card rounded-2xl p-3.5 flex items-center gap-3 text-left transition ${
                  active
                    ? 'border-indigo-400/50 bg-indigo-500/10'
                    : done
                      ? 'border-emerald-500/30 bg-emerald-500/5'
                      : 'opacity-70 hover:opacity-100'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-xs font-bold ${
                    done
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : active
                        ? 'bg-indigo-500 text-white'
                        : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {done ? <Check className="w-4 h-4" /> : item.num}
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-400">Step {item.num}</div>
                  <div className="text-xs sm:text-sm font-semibold text-white truncate">
                    {item.title}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {error && (
          <div className="mb-4 px-4 py-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs">
            {error}
          </div>
        )}

        <motion.div
          key={step}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-card rounded-3xl p-6 sm:p-8"
        >
          {step === 1 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-bold text-white">Upload Resume (PDF / DOCX)</h2>
                <p className="text-xs text-slate-400 mt-1">
                  ApplyPulse extracts your degree, CGPA, verified skills, projects, and profile links into editable fields.
                </p>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) void handleResumeUpload(dropped);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition ${
                  dragActive
                    ? 'border-indigo-400 bg-indigo-500/10'
                    : 'border-white/15 bg-slate-950/40 hover:border-indigo-400/50 hover:bg-slate-950/60'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const selected = e.target.files?.[0];
                    if (selected) void handleResumeUpload(selected);
                  }}
                />
                <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center mx-auto mb-3 text-indigo-300">
                  <UploadCloud className="w-6 h-6" />
                </div>
                <div className="text-sm font-semibold text-white">
                  {uploading
                    ? 'Extracting skills, education & CGPA...'
                    : 'Drag & drop your PDF/DOCX resume here, or click to browse'}
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  Max 5 MB • Stored securely per-tenant for automated applications
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={handleUseSampleResume}
                  className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-indigo-300 transition"
                >
                  ✨ Test Parser with Sample CS Resume
                </button>

                {resumeFileName && (
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-medium">
                    <Check className="w-3.5 h-3.5" />
                    Parsed: {resumeFileName} ({parserEngine || 'heuristic'})
                  </div>
                )}
              </div>

              {skills.length > 0 && (
                <div className="rounded-2xl bg-slate-950/60 border border-white/10 p-4">
                  <div className="text-xs font-semibold text-slate-300 mb-2">
                    Auto-Extracted Skills Preview ({skills.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {skills.map((s) => (
                      <span
                        key={s}
                        className="px-2.5 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/25 text-indigo-200 text-xs"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-5 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-sm font-semibold flex items-center gap-2 transition"
                >
                  Review Extracted Profile
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-bold text-white">Academic &amp; Eligibility Profile</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Used in real-time to check CGPA cutoffs, graduation batch filters, and skill match scores.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Full Name</label>
                  <input
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Degree</label>
                  <select
                    value={degree}
                    onChange={(e) => setDegree(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-white"
                  >
                    {['B.Tech', 'B.E.', 'B.Sc', 'BCA', 'M.Tech', 'MCA', 'M.Sc', 'MBA'].map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">Branch / Major</label>
                  <input
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Current Year</label>
                    <select
                      value={currentYear}
                      onChange={(e) => setCurrentYear(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-white"
                    >
                      {['1st Year', '2nd Year', '3rd Year', '4th Year', 'Graduated'].map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Grad Year</label>
                    <input
                      type="number"
                      min={2022}
                      max={2032}
                      value={graduationYear}
                      onChange={(e) => setGraduationYear(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-white tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">CGPA (out of 10.0)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={10}
                    value={cgpa}
                    onChange={(e) => setCgpa(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-white tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">Active Backlogs</label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { label: 'No Backlogs', val: false },
                      { label: 'Yes (Active)', val: true },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setHasActiveBacklogs(opt.val)}
                        className={`py-2 px-3 rounded-xl text-xs font-semibold border transition ${
                          hasActiveBacklogs === opt.val
                            ? opt.val
                              ? 'bg-rose-500/20 border-rose-500/40 text-rose-200'
                              : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                            : 'bg-slate-950/60 border-white/10 text-slate-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Verified Skills */}
              <div>
                <label className="block text-xs text-slate-300 mb-1.5">Verified Technical Skills</label>
                <div className="flex gap-2 mb-2">
                  <input
                    value={skillInput}
                    onChange={(e) => setSkillInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addSkill(skillInput);
                      }
                    }}
                    placeholder="Add a skill (e.g. Docker, Go, Prisma) and press Enter"
                    className="flex-1 px-3.5 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-white"
                  />
                  <button
                    type="button"
                    onClick={() => addSkill(skillInput)}
                    className="px-3.5 py-2 rounded-xl bg-indigo-500/20 border border-indigo-500/30 text-indigo-200 text-xs font-semibold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5 mb-3">
                  {skills.map((skill) => (
                    <span
                      key={skill}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-200 text-xs"
                    >
                      {skill}
                      <button
                        type="button"
                        onClick={() => setSkills(skills.filter((s) => s !== skill))}
                        className="hover:text-white"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {SUGGESTED_SKILLS.filter(
                    (s) => !skills.some((u) => u.toLowerCase() === s.toLowerCase())
                  )
                    .slice(0, 10)
                    .map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => addSkill(s)}
                        className="px-2.5 py-1 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-slate-400 hover:text-white text-[11px] transition"
                      >
                        + {s}
                      </button>
                    ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">GitHub URL</label>
                  <input
                    value={githubUrl}
                    onChange={(e) => setGithubUrl(e.target.value)}
                    placeholder="https://github.com/..."
                    className="w-full px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">LinkedIn URL</label>
                  <input
                    value={linkedinUrl}
                    onChange={(e) => setLinkedinUrl(e.target.value)}
                    placeholder="https://linkedin.com/in/..."
                    className="w-full px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Portfolio URL</label>
                  <input
                    value={portfolioUrl}
                    onChange={(e) => setPortfolioUrl(e.target.value)}
                    placeholder="https://yourportfolio.dev"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="px-5 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-sm font-semibold flex items-center gap-2"
                >
                  Preferences &amp; Automation
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-bold text-white">Job Preferences &amp; Automation Mode</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Control how ApplyPulse filters opportunities and whether high-match jobs auto-apply immediately.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-300 mb-1.5">Opportunity Type</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['Internship', 'Full-Time', 'Both'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setOpportunityType(t)}
                        className={`py-2 rounded-xl text-xs font-semibold border transition ${
                          opportunityType === t
                            ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200'
                            : 'bg-slate-950/60 border-white/10 text-slate-400'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1.5">Work Modes (Multi-Select)</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['Remote', 'Hybrid', 'On-Site'] as const).map((wm) => {
                      const active = workModes.includes(wm);
                      return (
                        <button
                          key={wm}
                          type="button"
                          onClick={() => toggleWorkMode(wm)}
                          className={`py-2 rounded-xl text-xs font-semibold border transition ${
                            active
                              ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                              : 'bg-slate-950/60 border-white/10 text-slate-400'
                          }`}
                        >
                          {wm}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Target Roles</label>
                  <div className="flex gap-2 mb-2">
                    <input
                      value={roleInput}
                      onChange={(e) => setRoleInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (roleInput.trim()) {
                            setTargetRoles([...targetRoles, roleInput.trim()]);
                            setRoleInput('');
                          }
                        }
                      }}
                      placeholder="Add role & press Enter"
                      className="flex-1 px-3 py-1.5 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {targetRoles.map((r) => (
                      <span
                        key={r}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-xs text-slate-200"
                      >
                        {r}
                        <button
                          type="button"
                          onClick={() => setTargetRoles(targetRoles.filter((x) => x !== r))}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">Preferred Cities</label>
                  <div className="flex gap-2 mb-2">
                    <input
                      value={cityInput}
                      onChange={(e) => setCityInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (cityInput.trim()) {
                            setPreferredCities([...preferredCities, cityInput.trim()]);
                            setCityInput('');
                          }
                        }
                      }}
                      placeholder="Add city & press Enter"
                      className="flex-1 px-3 py-1.5 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-white"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {preferredCities.map((c) => (
                      <span
                        key={c}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-xs text-slate-200"
                      >
                        {c}
                        <button
                          type="button"
                          onClick={() => setPreferredCities(preferredCities.filter((x) => x !== c))}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    Min Monthly Stipend (₹ / mo)
                  </label>
                  <input
                    type="number"
                    step={5000}
                    value={minStipend}
                    onChange={(e) => setMinStipend(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    Min Full-Time CTC (₹ / yr)
                  </label>
                  <input
                    type="number"
                    step={100000}
                    value={minCtc}
                    onChange={(e) => setMinCtc(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-white tabular-nums"
                  />
                </div>
              </div>

              {/* Automation Mode */}
              <div className="rounded-2xl bg-slate-950/60 border border-white/10 p-4 space-y-3">
                <div className="text-xs font-semibold text-white">Automation Mode</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setAutomationMode('auto_apply')}
                    className={`p-3.5 rounded-xl border text-left transition ${
                      automationMode === 'auto_apply'
                        ? 'bg-indigo-500/15 border-indigo-400/50'
                        : 'bg-slate-900/50 border-white/10'
                    }`}
                  >
                    <div className="text-xs font-bold text-white">
                      Auto-Apply (≥{threshold}% Match)
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      Automatically generates a tailored 3-sentence pitch and applies to high-match eligible jobs.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAutomationMode('queue_approval')}
                    className={`p-3.5 rounded-xl border text-left transition ${
                      automationMode === 'queue_approval'
                        ? 'bg-indigo-500/15 border-indigo-400/50'
                        : 'bg-slate-900/50 border-white/10'
                    }`}
                  >
                    <div className="text-xs font-bold text-white">Queue for 1-Click Approval</div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      Stages every eligible job with a drafted pitch for your 1-click sign-off before submitting.
                    </div>
                  </button>
                </div>

                {automationMode === 'auto_apply' && (
                  <div className="pt-1">
                    <div className="flex justify-between text-xs text-slate-300 mb-1">
                      <span>Minimum Auto-Apply Match Threshold</span>
                      <span className="font-mono font-bold text-indigo-300">{threshold}%</span>
                    </div>
                    <input
                      type="range"
                      min={65}
                      max={95}
                      step={5}
                      value={threshold}
                      onChange={(e) => setThreshold(Number(e.target.value))}
                      className="w-full accent-indigo-500"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleComplete}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-emerald-500 hover:from-indigo-400 hover:to-emerald-400 text-white text-sm font-semibold shadow-lg shadow-indigo-500/20 flex items-center gap-2 disabled:opacity-60"
                >
                  {saving ? 'Activating Workspace...' : 'Save & Launch ApplyPulse'}
                  <Sparkles className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </motion.div>
      </div>
    </div>
  );
}
