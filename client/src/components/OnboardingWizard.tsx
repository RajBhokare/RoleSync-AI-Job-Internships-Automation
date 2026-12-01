import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileText,
  Plus,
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
import { BrandLogo } from './ui/BrandLogo';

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
    <div className="min-h-screen bg-[#FAFAFA] dark:bg-[#09090B] py-10 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BrandLogo className="w-6 h-6" />
            <span className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              RoleSync Setup
            </span>
          </div>
          <span className="text-xs font-mono text-zinc-500">Step {step} of 3</span>
        </div>

        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Configure Eligibility &amp; Automation
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Upload your resume to auto-fill academic details, verify skills, and set automation rules.
          </p>
        </div>

        {/* Stepper */}
        <div className="surface-card rounded-xl p-1.5 grid grid-cols-3 gap-1.5">
          {[
            { num: 1, title: 'Resume Import' },
            { num: 2, title: 'Academics & Skills' },
            { num: 3, title: 'Preferences' },
          ].map((item) => {
            const active = step === item.num;
            const done = step > item.num;
            return (
              <button
                key={item.num}
                type="button"
                onClick={() => setStep(item.num as 1 | 2 | 3)}
                className={`py-2 px-3 rounded-lg text-xs font-medium flex items-center justify-center gap-2 transition-colors ${
                  active
                    ? 'bg-zinc-100 dark:bg-[#16161B] text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-white/[0.08]'
                    : done
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                <span className="font-mono text-[11px]">
                  {done ? <Check className="w-3.5 h-3.5" /> : `0${item.num}`}
                </span>
                <span>{item.title}</span>
              </button>
            );
          })}
        </div>

        {error && (
          <div className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-xs">
            {error}
          </div>
        )}

        <motion.div
          key={step}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          className="surface-card rounded-xl p-6 space-y-5"
        >
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Upload Resume (PDF / DOCX)
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  RoleSync extracts your degree, CGPA, skills, and links into editable fields.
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
                className={`cursor-pointer rounded-xl border border-dashed p-8 text-center transition-colors ${
                  dragActive
                    ? 'border-zinc-400 dark:border-white/40 bg-zinc-100 dark:bg-white/[0.04]'
                    : 'border-zinc-300 dark:border-white/[0.12] hover:border-zinc-400 dark:hover:border-white/25'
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
                <UploadCloud className="w-7 h-7 text-zinc-400 mx-auto mb-2.5" />
                <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                  {uploading
                    ? 'Extracting profile fields...'
                    : 'Drop PDF/DOCX resume here or click to browse'}
                </div>
                <div className="text-[11px] text-zinc-500 mt-1">Max 5 MB</div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={handleUseSampleResume}
                  className="px-3 py-1.5 rounded-lg btn-secondary text-xs inline-flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Load Sample CS Resume
                </button>

                {resumeFileName && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-mono">
                    <Check className="w-3 h-3" />
                    {resumeFileName} ({parserEngine || 'heuristic'})
                  </span>
                )}
              </div>

              {skills.length > 0 && (
                <div className="pt-3 border-t border-zinc-200 dark:border-white/[0.08] space-y-2">
                  <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Extracted Skills ({skills.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {skills.map((s) => (
                      <span
                        key={s}
                        className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-white/[0.05] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-700 dark:text-zinc-300"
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
                  className="px-4 py-2 rounded-lg btn-primary text-xs inline-flex items-center gap-1.5"
                >
                  Continue
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Full Name
                  </label>
                  <input
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg input-field text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Degree
                  </label>
                  <select
                    value={degree}
                    onChange={(e) => setDegree(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg input-field text-xs"
                  >
                    {['B.Tech', 'B.E.', 'B.Sc', 'BCA', 'M.Tech', 'MCA', 'M.Sc', 'MBA'].map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Branch / Major
                  </label>
                  <input
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg input-field text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                      Current Year
                    </label>
                    <select
                      value={currentYear}
                      onChange={(e) => setCurrentYear(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg input-field text-xs"
                    >
                      {['1st Year', '2nd Year', '3rd Year', '4th Year', 'Graduated'].map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                      Grad Year
                    </label>
                    <input
                      type="number"
                      min={2022}
                      max={2032}
                      value={graduationYear}
                      onChange={(e) => setGraduationYear(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg input-field text-xs font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    CGPA (out of 10.0)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={10}
                    value={cgpa}
                    onChange={(e) => setCgpa(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg input-field text-xs font-mono tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Active Backlogs
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { label: 'None', val: false },
                      { label: 'Active', val: true },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setHasActiveBacklogs(opt.val)}
                        className={`py-2 px-3 rounded-lg text-xs font-medium border transition-colors ${
                          hasActiveBacklogs === opt.val
                            ? opt.val
                              ? 'bg-rose-500/10 border-rose-500/30 text-rose-500'
                              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                            : 'btn-secondary'
                        }`}
                      >
                        {opt.label}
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
                        addSkill(skillInput);
                      }
                    }}
                    placeholder="Add skill and press Enter..."
                    className="flex-1 px-3 py-1.5 rounded-lg input-field text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => addSkill(skillInput)}
                    className="px-3 py-1.5 rounded-lg btn-secondary text-xs inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5 mb-2">
                  {skills.map((skill) => (
                    <span
                      key={skill}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-800 dark:text-zinc-200"
                    >
                      {skill}
                      <button
                        type="button"
                        onClick={() => setSkills(skills.filter((s) => s !== skill))}
                        className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-100"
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
                    .slice(0, 8)
                    .map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => addSkill(s)}
                        className="px-2 py-0.5 rounded border border-zinc-200 dark:border-white/[0.08] text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                      >
                        + {s}
                      </button>
                    ))}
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

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-3.5 py-2 rounded-lg btn-secondary text-xs inline-flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="px-4 py-2 rounded-lg btn-primary text-xs inline-flex items-center gap-1.5"
                >
                  Preferences
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Opportunity Type
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['Internship', 'Full-Time', 'Both'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setOpportunityType(t)}
                        className={`py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                          opportunityType === t ? 'btn-primary' : 'btn-secondary'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Work Modes
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['Remote', 'Hybrid', 'On-Site'] as const).map((wm) => (
                      <button
                        key={wm}
                        type="button"
                        onClick={() => toggleWorkMode(wm)}
                        className={`py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                          workModes.includes(wm) ? 'btn-primary' : 'btn-secondary'
                        }`}
                      >
                        {wm}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Target Roles
                  </label>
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
                    className="w-full px-3 py-1.5 rounded-lg input-field text-xs mb-2"
                  />
                  <div className="flex flex-wrap gap-1">
                    {targetRoles.map((r) => (
                      <span
                        key={r}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-100 dark:bg-white/[0.06] text-xs"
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
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Preferred Cities
                  </label>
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
                    className="w-full px-3 py-1.5 rounded-lg input-field text-xs mb-2"
                  />
                  <div className="flex flex-wrap gap-1">
                    {preferredCities.map((c) => (
                      <span
                        key={c}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-100 dark:bg-white/[0.06] text-xs"
                      >
                        {c}
                        <button
                          type="button"
                          onClick={() =>
                            setPreferredCities(preferredCities.filter((x) => x !== c))
                          }
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Min Stipend (₹ / month)
                  </label>
                  <input
                    type="number"
                    step={5000}
                    value={minStipend}
                    onChange={(e) => setMinStipend(Number(e.target.value))}
                    className="w-full px-3 py-1.5 rounded-lg input-field text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Min Full-Time CTC (₹ / yr)
                  </label>
                  <input
                    type="number"
                    step={100000}
                    value={minCtc}
                    onChange={(e) => setMinCtc(Number(e.target.value))}
                    className="w-full px-3 py-1.5 rounded-lg input-field text-xs font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-zinc-200 dark:border-white/[0.08] space-y-3">
                <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Automation Mode
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setAutomationMode('auto_apply')}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      automationMode === 'auto_apply'
                        ? 'bg-zinc-100 dark:bg-white/[0.06] border-zinc-400 dark:border-white/30'
                        : 'border-zinc-200 dark:border-white/[0.08]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Auto-Apply (≥{threshold}% Match)
                    </div>
                    <div className="text-[11px] text-zinc-500 mt-0.5">
                      Automatically drafts pitches and submits eligible high-match jobs.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAutomationMode('queue_approval')}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      automationMode === 'queue_approval'
                        ? 'bg-zinc-100 dark:bg-white/[0.06] border-zinc-400 dark:border-white/30'
                        : 'border-zinc-200 dark:border-white/[0.08]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Manual Approval Queue
                    </div>
                    <div className="text-[11px] text-zinc-500 mt-0.5">
                      Stages every eligible job for your review and 1-click sign-off.
                    </div>
                  </button>
                </div>

                {automationMode === 'auto_apply' && (
                  <div>
                    <div className="flex justify-between text-xs text-zinc-500 mb-1">
                      <span>Match Threshold</span>
                      <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                        {threshold}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={65}
                      max={95}
                      step={5}
                      value={threshold}
                      onChange={(e) => setThreshold(Number(e.target.value))}
                      className="w-full accent-zinc-900 dark:accent-zinc-100"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-3.5 py-2 rounded-lg btn-secondary text-xs inline-flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleComplete}
                  className="px-4 py-2 rounded-lg btn-primary text-xs inline-flex items-center gap-1.5"
                >
                  {saving ? 'Activating...' : 'Save & Launch RoleSync'}
                  <Check className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </motion.div>
      </div>
    </div>
  );
}
