import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  CheckCircle2,
  Clock,
  Layers,
  Mail,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { BrandLogo } from './ui/BrandLogo';
import { MatchRing } from './ui/MatchRing';

interface LandingPageProps {
  onGetStarted: (mode: 'login' | 'register') => void;
  onLaunchDemo: () => Promise<void>;
  demoBusy?: boolean;
}

const PREVIEW_TABS = [
  { id: 'feed', label: 'Live 5-Platform Feed', icon: Briefcase },
  { id: 'queue', label: 'Auto-Apply & Q&A Vault', icon: Zap },
  { id: 'inbox', label: 'Career Gmail Filter', icon: Mail },
] as const;

const PLATFORMS = [
  { name: 'LinkedIn', dot: 'bg-sky-400', role: 'OAuth & Global Listings' },
  { name: 'Unstop', dot: 'bg-indigo-400', role: 'Campus & Open Roles' },
  { name: 'Internshala', dot: 'bg-cyan-400', role: 'Verified Tech Internships' },
  { name: 'Indeed', dot: 'bg-blue-400', role: 'Full-Time & Fresher Feed' },
  { name: 'Glassdoor', dot: 'bg-emerald-400', role: 'Cross-Platform Dedupe' },
];

const WORKFLOW = [
  {
    step: '01',
    title: 'Ingest & Live URL Verification',
    desc: 'Pulls active roles across 5 boards, strips tracking clutter, and rejects 404/closed pages before insertion.',
  },
  {
    step: '02',
    title: 'O(1) Eligibility & Watchlist Ranking',
    desc: 'Checks CGPA, batch, backlogs, canonical skill synonyms, exponential freshness decay, and pinned companies.',
  },
  {
    step: '03',
    title: 'Q&A Vault, ATS Diff & Cold Outreach',
    desc: 'Maps reusable screener answers, diffs resume keywords honestly, and prepares tailored founder emails.',
  },
  {
    step: '04',
    title: 'Noise-Free Gmail & Deadline Countdown',
    desc: 'Drops OTPs and promos at the query layer, advances Kanban rounds, and surfaces <72h OA timers.',
  },
];

export function LandingPage({
  onGetStarted,
  onLaunchDemo,
  demoBusy = false,
}: LandingPageProps) {
  const [previewTab, setPreviewTab] = useState<'feed' | 'queue' | 'inbox'>('feed');

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 relative overflow-hidden">
      {/* Subtle top ambient hairline sheen */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.05),transparent_70%)]"
      />

      {/* Navigation */}
      <header className="relative z-10 border-b border-white/[0.08] bg-[#09090B]/80 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <BrandLogo className="w-6 h-6" />
            <span className="text-sm font-semibold tracking-tight text-zinc-100">RoleSync</span>
            <span className="hidden sm:inline-flex px-2 py-0.5 rounded bg-white/[0.04] border border-white/[0.08] text-[10px] font-mono text-zinc-400">
              v2.0
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-xs text-zinc-400">
            <a href="#platforms" className="hover:text-zinc-100 transition-colors">
              Platforms
            </a>
            <a href="#workflow" className="hover:text-zinc-100 transition-colors">
              Engine Workflow
            </a>
            <a href="#preview" className="hover:text-zinc-100 transition-colors">
              Command Center
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onGetStarted('login')}
              className="px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/10 text-zinc-200 hover:bg-white/[0.08] text-xs font-medium transition-colors"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onGetStarted('register')}
              className="px-3.5 py-1.5 rounded-lg bg-zinc-100 text-zinc-950 hover:bg-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              Get Started
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pt-16 pb-20 space-y-20">
        <section className="max-w-3xl space-y-6">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-[11px] font-mono text-zinc-300"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Live Multi-Platform Job Aggregator • Zero Mock Listings
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: 0.04, ease: [0.22, 1, 0.36, 1] }}
            className="text-3xl sm:text-5xl font-semibold tracking-tight text-zinc-50 leading-[1.12]"
          >
            One deterministic command center for your entire job &amp; internship hunt.
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            className="text-sm sm:text-base text-zinc-400 leading-relaxed max-w-2xl"
          >
            RoleSync aggregates HTTP-verified openings across LinkedIn, Unstop, Indeed,
            Internshala, and Glassdoor, gates roles by CGPA &amp; batch eligibility, prepares Q&amp;A
            payloads, and syncs career-only Gmail deadlines directly to your tracker.
          </motion.p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onGetStarted('register')}
              className="px-4 py-2.5 rounded-lg bg-zinc-100 text-zinc-950 hover:bg-white text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors"
            >
              Create Free Account
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={demoBusy}
              onClick={() => void onLaunchDemo()}
              className="px-4 py-2.5 rounded-lg bg-white/[0.04] border border-white/10 text-zinc-200 hover:bg-white/[0.08] text-xs sm:text-sm font-medium transition-colors"
            >
              {demoBusy ? 'Opening Demo Workspace...' : 'Explore Live Demo Workspace'}
            </button>
          </div>
        </section>

        {/* Interactive Dashboard Preview */}
        <section id="preview" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.08]">
              {PREVIEW_TABS.map((t) => {
                const active = previewTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setPreviewTab(t.id)}
                    className={`relative px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                      active ? 'text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="landingPreviewTab"
                        className="absolute inset-0 rounded-md bg-[#16161B] border border-white/[0.1]"
                        transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                      />
                    )}
                    <t.icon className="w-3.5 h-3.5 relative z-10" />
                    <span className="relative z-10">{t.label}</span>
                  </button>
                );
              })}
            </div>
            <span className="text-[11px] font-mono text-zinc-500">
              Press ? inside the app for keyboard shortcuts
            </span>
          </div>

          <div className="rounded-2xl bg-[#111114] border border-white/[0.09] overflow-hidden shadow-2xl">
            {/* Mock Command Header */}
            <div className="px-5 py-3 border-b border-white/[0.08] bg-[#0C0C0F] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span className="font-mono text-zinc-300">Engine Active • ≥85% Match</span>
              </div>
              <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-400">
                <span className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/20 text-amber-400 inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  OA Due 14h:22m
                </span>
                <span className="px-2 py-0.5 rounded bg-white/[0.04] border border-white/[0.08]">
                  ⌘K
                </span>
              </div>
            </div>

            {previewTab === 'feed' && (
              <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {[
                  {
                    company: 'Razorpay',
                    role: 'Software Engineering Intern (Full Stack)',
                    score: 96,
                    mode: 'Hybrid • Bengaluru',
                    comp: '₹45,000/month',
                    platforms: ['LinkedIn', 'Unstop'],
                    skills: ['React', 'TypeScript', 'Node.js', 'PostgreSQL'],
                  },
                  {
                    company: 'Postman',
                    role: 'Backend Platform Intern',
                    score: 92,
                    mode: 'Remote',
                    comp: '₹50,000/month',
                    platforms: ['Internshala'],
                    skills: ['Node.js', 'REST APIs', 'Docker', 'PostgreSQL'],
                  },
                ].map((item) => (
                  <div
                    key={item.role}
                    className="rounded-xl bg-[#09090B] border border-white/[0.08] p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium text-zinc-400">{item.company}</span>
                          {item.platforms.map((p) => (
                            <span
                              key={p}
                              className="px-2 py-0.5 rounded bg-white/[0.04] border border-white/[0.08] text-[10px] font-mono text-zinc-300"
                            >
                              {p}
                            </span>
                          ))}
                        </div>
                        <div className="text-sm font-semibold text-zinc-100">{item.role}</div>
                      </div>
                      <MatchRing score={item.score} size={40} />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-zinc-400">
                      <span className="text-emerald-400 inline-flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3" /> Verified Link ✓
                      </span>
                      <span>• {item.mode}</span>
                      <span className="text-zinc-200">• {item.comp}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {item.skills.map((s) => (
                        <span
                          key={s}
                          className="px-2 py-0.5 rounded text-[11px] bg-emerald-500/10 border border-emerald-500/20 text-emerald-400"
                        >
                          ✓ {s}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {previewTab === 'queue' && (
              <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl bg-[#09090B] border border-white/[0.08] p-4 space-y-2.5">
                  <div className="text-xs font-semibold text-zinc-200">
                    Q&amp;A Memory Vault Auto-Injection
                  </div>
                  <div className="space-y-2 text-xs text-zinc-400">
                    <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                      <span className="text-zinc-200 font-medium">Availability:</span> Immediate joiner
                      (0 days notice), Class of 2027.
                    </div>
                    <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                      <span className="text-zinc-200 font-medium">Honest ATS Diff:</span> Matched
                      4/5 keywords cleanly; flagged Redis as optional upskill.
                    </div>
                  </div>
                </div>
                <div className="rounded-xl bg-[#09090B] border border-white/[0.08] p-4 space-y-2.5">
                  <div className="text-xs font-semibold text-zinc-200">
                    Cross-Platform Duplicate Guard
                  </div>
                  <div className="text-[11px] font-mono text-zinc-400 space-y-1.5">
                    <div className="flex items-center gap-2 text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      SHA256 dedupe prevented duplicate apply across LinkedIn &amp; Unstop
                    </div>
                    <div className="text-zinc-500">
                      Tailored 3-sentence pitch + Proof-of-Submission JSON logged
                    </div>
                  </div>
                </div>
              </div>
            )}

            {previewTab === 'inbox' && (
              <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl bg-[#09090B] border border-white/[0.08] p-4 space-y-2">
                  <div className="text-xs font-semibold text-emerald-400">
                    Stage-1 Search Operator Filter Active
                  </div>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Automatically skips promotional blasts, OTPs, newsletters, and digest emails before fetching thread payloads.
                  </p>
                </div>
                <div className="rounded-xl bg-[#09090B] border border-white/[0.08] p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-100">
                      Interview Invite • Round 1
                    </span>
                    <span className="text-[11px] font-mono text-amber-400">Due within 36h</span>
                  </div>
                  <p className="text-xs text-zinc-400">
                    Linked Kanban card auto-moved to Shortlisted / OA with extracted Calendly scheduling link.
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 5-Platform Capability Strip */}
        <section id="platforms" className="space-y-4">
          <div className="text-xs font-mono uppercase tracking-wider text-zinc-500">
            Unified Aggregation &amp; Deduplication
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {PLATFORMS.map((p) => (
              <div
                key={p.name}
                className="rounded-xl bg-[#111114] border border-white/[0.08] p-3.5 space-y-1"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                  <span className={`w-2 h-2 rounded-full ${p.dot}`} />
                  {p.name}
                </div>
                <div className="text-[11px] text-zinc-500">{p.role}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Workflow */}
        <section id="workflow" className="space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-mono uppercase tracking-wider text-zinc-500">
              End-to-End Automation Pipeline
            </div>
            <div className="flex items-center gap-3 text-[11px] font-mono text-zinc-500">
              <span className="inline-flex items-center gap-1">
                <Layers className="w-3 h-3" /> RLS Isolated
              </span>
              <span className="inline-flex items-center gap-1">
                <BarChart3 className="w-3 h-3" /> Skill-Gap Analytics
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {WORKFLOW.map((item) => (
              <div
                key={item.step}
                className="rounded-xl bg-[#111114] border border-white/[0.08] p-4 space-y-2"
              >
                <span className="text-[11px] font-mono text-zinc-500">{item.step}</span>
                <h3 className="text-sm font-semibold tracking-tight text-zinc-100">
                  {item.title}
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
