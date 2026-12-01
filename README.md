# RoleSync

**Multi-Platform Job Aggregator, Eligibility Gatekeeper, Auto-Apply Engine & Noise-Free Career Gmail Tracker**

RoleSync is a multi-tenant, full-stack SaaS platform built for students, fresh graduates, and software engineers to manage their entire internship and full-time job search from one command center. It aggregates **live, non-expired, link-verified** technical roles across multiple boards, enforces strict academic and skill eligibility checks, automates application preparation with a reusable Q&A Memory Vault, tracks multi-round interviews, and filters recruitment updates out of Gmail with automatic deadline countdowns.

---

## System Architecture

```mermaid
flowchart LR
  UI["React + Vite + Tailwind + Framer Motion"] -->|REST + JWT| API["Node.js + Express API"]
  API --> Auth["Auth, Profile & Resume Parser"]
  API --> Ingest["5-Platform Live Ingestion + URL Verifier"]
  API --> Engine["Eligibility Gatekeeper & ATS Keyword Diff"]
  API --> Auto["Auto-Apply Dial + Q&A Vault + Outreach"]
  API --> Gmail["2-Stage Career Gmail Sync & Deadline Extractor"]
  API --> Analytics["Funnel & Skill-Gap Intelligence"]
  API --> DB["PostgreSQL / Supabase (RLS) or Embedded PGlite"]
  Ingest -.-> Cron["node-cron (Sweep 30m • Sync 2h)"]
```

---

## Core Capabilities

### 1. Live, Non-Expired & Link-Verified Job Aggregator
- **Zero Mock or Synthetic Listings:** Every listing stored in `job_listings` originates from an active external source (`is_mock = FALSE`, `is_active = TRUE`, `expires_at > NOW()`, `verified_apply_url LIKE 'https://%'`). Startup and sync pipelines purge invalid or mock records automatically.
- **Multi-Platform Ingestion (`/server/src/services/ingestion`):**
  - **LinkedIn, Indeed & Glassdoor** via JSearch API (`globalJobsAdapter.ts`) when `JSEARCH_API_KEY` is configured, automatically falling back to free no-key live software APIs (**Remotive**, **Arbeitnow**, and **Himalayas**) when unset.
  - **Unstop** open-opportunity adapter (`unstopAdapter.ts`) filtering `oppstatus=open` and resolving canonical `https://unstop.com/...` links.
  - **Internshala** tech internship/fresher parser (`internshalaAdapter.ts`) with `cheerio` extraction and `https://internshala.com/...` canonicalization.
- **Mandatory Live URL Verification (`urlVerifier.ts`):** Normalizes relative URLs, strips tracking parameters, executes concurrency-8 `HEAD` + range `GET` HTTP reachability checks (4s timeout + 15-minute in-memory TTL cache), rejects HTTP `>= 400`, and scans response bodies for closed-listing markers (`"application closed"`, `"no longer accepting"`, `"opportunity has expired"`, `"page not found"`).
- **Domain Relevance, Watchlist & Priority Ranking:** Filters out non-technical roles via `domainFilter.ts`, deduplicates cross-posted openings via SHA256 `dedupe_hash` (`normalizeCompany` + `normalizeRole` with `sde`/`fe`/`be` normalization), supports **"Today's Top 10" Focus Mode** (`F` shortcut), and applies exponential freshness decay `exp(-ageHours / 48)` plus `+8` **Company Watchlist** boost.

### 2. Academic Gatekeeper & Honest ATS Keyword Analyzer
- **Eligibility Gatekeeper (`eligibilityEngine.ts` + `skillTaxonomy.ts`):** Uses canonical O(1) synonym sets (`py -> python`, `aws -> amazon web services`, `reactjs -> react`, etc.) to evaluate graduation batch, minimum CGPA, active backlogs, opportunity type, work mode (`remote` / `hybrid` / `onsite`), location alignment, compensation threshold, and eligibility tier (`eligible | partial | ineligible`).
- **Honest ATS Keyword Diff & Tailored Bullets (`atsAnalyzer.ts`, `pitchService.ts`):** Compares extracted job keywords directly against uploaded PDF/DOCX/TXT resume text (`pdf-parse` / `mammoth`), projects, experience, and profile skills—reporting exact **Matched** vs. **Missing** keywords plus honest project bullet reframings without fabricating candidate experience.

### 3. Flexible Auto-Apply Dial, Q&A Memory Vault, Outreach & Prep Briefs
- **Unified Engine Modes (`Auto | Queue | Off`):** Auto-submits applications above a configurable threshold (default `>= 85%`) with cross-platform duplicate protection (`company_normalized + role_normalized`), or routes roles to the **Review Queue** for 1-click approval and batch submission.
- **Smart Q&A Memory Vault (`/api/qa-vault`):** Pre-seeds standard screener answers (`availability`, `expected_compensation`, `why_hire_you`, `notice_period`, `location_relocation`) from the user's profile and automatically injects `qaAnswers` into application payloads.
- **Pitch Editor, Cold Outreach & Interview Prep (`pitchService.ts`):** Generates 3-sentence pitches in **`Concise` | `Technical` | `Direct`** tones, 4-line founder/recruiter outreach drafts with **Open Pre-Filled in Gmail**, and auto-generated **Interview Prep Briefs** (`GET /api/applications/:id/prep-brief`).

### 4. Multi-Round Lifecycle Tracker, CSV Export & Skill-Gap Analytics
- **Kanban + Table Tracker:** Drag-and-drop pipeline stages (`Discovered / Queued`, `Submitted`, `Shortlisted / OA`, `Approved / Offer`, `Rejected`) with multi-round interview pills (`Round 1`, `Round 2`, ...), linked Career Gmail badges, Proof-of-Submission JSON payload logs, and **1-Click CSV Export** (`GET /api/applications/export.csv`).
- **Skill-Gap & Rejection Analytics (`/api/analytics`):** Conversion funnel (`Discovered -> Submitted -> OA / Assessment -> Interview -> Offer`), response rate breakdown per platform, and **Top 5 Blocking Skills** aggregated across rejections and `55–84%` near-match roles with 1-click skill addition.

### 5. Public Landing Page, Keyboard Navigation & Noise-Free Career Gmail
- **Studio-Grade Landing Page (`/` → `/app/*`):** Unauthenticated showcase featuring interactive Live Feed / Auto-Apply / Career Gmail previews, platform strip, workflow overview, and `?` Keyboard Shortcuts modal (`⌘K`, `J`/`K`, `Enter`, `A`, `D`, `X`, `F`).
- **Two-Stage Career Classifier (`gmailSyncService.ts` & `emailClassifierService.ts`):** Stage 1 pre-filters Gmail queries (`-category:promotions -category:social -category:forums ...`) before fetching messages, and Stage 2 extracts companies, deadlines (`within 48h`, `before Dec 12`), action links, and increments `interview_round` automatically.

### 6. Multi-Tenant Security & Zero-Config Persistence
- **PostgreSQL / Supabase Row-Level Security:** Full `schema.sql` with `current_app_user_id()` (`app.current_user_id` transaction context and `request.jwt.claim.sub`) scoping user tables strictly per tenant, plus AES-256-GCM encryption (`crypto.ts`) for OAuth tokens.
- **Embedded PGlite Mode (`DATABASE_URL` empty):** Boots PGlite cleanly in-memory backed by serialized atomic snapshots at `server/data/pg-snapshot.json`, eliminating local Postgres setup for immediate development.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 18, TypeScript, Vite 6, Tailwind CSS 3, Framer Motion, Lucide React, `Inter` + `JetBrains Mono` |
| **Backend** | Node.js, Express 4, TypeScript, Zod, `node-cron`, Multer, `pdf-parse`, Mammoth, Cheerio, `bcryptjs`, JWT |
| **Database & Storage** | PostgreSQL (`pg`) / Supabase (Auth + Storage + RLS) + Embedded `@electric-sql/pglite` fallback |
| **External & AI APIs** | RapidAPI JSearch, Unstop Public API, Internshala, Remotive, Arbeitnow, Himalayas, Google OAuth 2.0 + Gmail API (`gmail.readonly`), Google Gemini / OpenAI |

---

## Repository Structure

```text
rolesync/
├── database/
│   └── schema.sql                  # Full PostgreSQL / Supabase schema, triggers, indexes & RLS policies
├── schema.sql                      # Root mirror of database/schema.sql
├── .env.example                    # Environment configuration template
├── package.json                    # Root monorepo scripts (dev, build, test, seed)
├── server/
│   ├── src/
│   │   ├── app.ts                  # Express app setup & API router mounting
│   │   ├── index.ts                # Bootstrap (DB init, demo seed, cron workers, graceful shutdown)
│   │   ├── config/env.ts           # Typed environment loader
│   │   ├── db/
│   │   │   ├── client.ts           # Dual pg Pool + PGlite snapshot manager & RLS transaction helper
│   │   │   ├── seed.ts             # Live initial catalog + demo tenant bootstrap
│   │   │   └── seedCli.ts          # CLI seed entrypoint
│   │   ├── middleware/auth.ts      # JWT + optional Supabase token authentication
│   │   ├── routes/
│   │   │   ├── authRoutes.ts       # Register, login, Google OAuth + sandbox, demo workspace, /me
│   │   │   ├── profileRoutes.ts    # Academic/preference updates, automation dial, resume upload/download
│   │   │   ├── qaVaultRoutes.ts    # Q&A Memory Vault CRUD endpoints
│   │   │   ├── jobs.ts             # Live feed, on-demand sync, poll, mark-expired, signed webhook
│   │   │   ├── applicationRoutes.ts# Pipeline list, logs, 1-click apply, auto-apply, approve, drafts, preview
│   │   │   ├── gmailRoutes.ts      # OAuth, sandbox, sync, simulate, emails, urgent deadlines, read state
│   │   │   └── analyticsRoutes.ts  # Funnel, platform response rates & blocking skills
│   │   ├── services/
│   │   │   ├── ingestion/          # unstopAdapter, internshalaAdapter, globalJobsAdapter, urlVerifier,
│   │   │   │                       # domainFilter, expirationSweeper, upsertJobListing, orchestrator
│   │   │   ├── atsAnalyzer.ts      # Honest resume-vs-job keyword diffing
│   │   │   ├── autoApplyService.ts # Deduplication, Q&A payload builder, auto/1-click apply engine
│   │   │   ├── eligibilityEngine.ts# Academic hard gates, skill aliases & weighted scoring
│   │   │   ├── pitchService.ts     # Concise/Technical/Direct pitches & cold outreach drafts
│   │   │   ├── qaVaultService.ts   # Pre-seeded screener templates & payload mapping
│   │   │   ├── resumeParserService.ts # PDF/DOCX/TXT extraction (Gemini / OpenAI / heuristic)
│   │   │   ├── emailClassifierService.ts # 2-stage noise exclusion & OA/interview deadline extraction
│   │   │   ├── gmailSyncService.ts # Gmail REST sync, status updates & interview_round increments
│   │   │   ├── analyticsService.ts # Funnel, platform & blocking-skill aggregation
│   │   │   └── storageService.ts   # Supabase Storage + local disk resume storage
│   │   ├── tests/rolesync.test.ts  # Unit & multi-tenant end-to-end integration test suites
│   │   └── workers/cronWorkers.ts  # 30m expiration sweep, 2h ingestion & Gmail sync workers
├── client/
│   ├── src/
│   │   ├── App.tsx                 # Shell, Engine Status Bar, Urgent Banner, KPI Ribbon, Drawer/Palette routing
│   │   ├── pages/LiveFeed.tsx      # Multi-platform verified feed, filters, dead-link reporting
│   │   └── components/
│   │       ├── AuthScreen.tsx      # Email/password, Google OAuth/sandbox & Demo Workspace entry
│   │       ├── OnboardingWizard.tsx# 3-step resume, eligibility & automation onboarding
│   │       ├── JobDetailDrawer.tsx # 480px drawer: ATS keyword diff, outreach & Q&A payload preview
│   │       ├── AutoApplyQueueView.tsx & QueuePitchDrawer.tsx
│   │       ├── ApplicationsTrackerView.tsx & ApplicationDetailDrawer.tsx
│   │       ├── CareerInboxView.tsx & UrgentDeadlineBanner.tsx
│   │       ├── AnalyticsView.tsx   # Funnel, platform metrics & Top 5 Blocking Skills checklist
│   │       ├── SettingsProfileView.tsx & QaVaultSection.tsx
│   │       ├── CommandPalette.tsx  # Global Cmd+K / Ctrl+K switcher & quick actions
│   │       └── KpiSummaryBar.tsx, PlatformBadge.tsx, ui/BrandLogo.tsx, ui/MatchRing.tsx
```

---

## Database Schema Overview (`/database/schema.sql`)

| Table | Purpose |
| --- | --- |
| `public.users` | Tenant identities (`email`, `password_hash`, `auth_provider`, `google_id`, `supabase_uid`, `onboarding_completed`) |
| `public.user_profiles` | Academic gates (`degree`, `branch`, `graduation_year`, `cgpa`, `has_active_backlogs`), parsed resume metadata, skills & automation config |
| `public.qa_memory_vault` | Per-user screener Q&A entries (`availability`, `compensation`, `motivation`, `work_auth`, `custom`) |
| `public.job_listings` | Verified live job catalog (`dedupe_hash`, `sources` JSONB, `verified_apply_url`, `link_verified_at`, `expires_at`, `is_active`, `is_mock`) |
| `public.sync_runs` | Audit log for platform ingestion counts, rejected dead links, and expiration sweeps |
| `public.applications` | User pipeline state (`status`, `interview_round`, `eligibility_breakdown`, `tailored_pitch`, `outreach_draft`, `application_payload`) |
| `public.application_logs` | Event timeline (`auto_applied`, `manual_applied`, `queued`, `duplicate_skipped`, `status_synced_from_email`, `status_changed`) |
| `public.gmail_tokens` | Encrypted OAuth credentials (`access_token_enc`, `refresh_token_enc`) and scan counters |
| `public.filtered_emails` | Career-only emails with `linked_application_id`, `extracted_deadline`, `deadline_label`, `action_link`, and `is_read` |

---

## REST API Reference

| Group | Endpoints |
| --- | --- |
| **Health** | `GET /api/health` |
| **Auth** | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/google`, `GET /api/auth/google/callback`, `POST /api/auth/google/sandbox`, `POST /api/auth/demo`, `GET /api/auth/me` |
| **Profile & Resume** | `GET /api/profile`, `PUT /api/profile`, `PUT /api/profile/watchlist`, `PATCH /api/profile/automation`, `POST /api/profile/resume`, `GET /api/profile/resume/download` |
| **Q&A Vault** | `GET /api/qa-vault`, `POST /api/qa-vault`, `PUT /api/qa-vault/:id`, `DELETE /api/qa-vault/:id` |
| **Live Jobs** | `GET /api/jobs/live` (`focusTop10`, `watchlistOnly`), `GET /api/jobs`, `POST /api/jobs/sync`, `POST /api/jobs/poll`, `POST /api/jobs/:id/mark-expired`, `POST /api/jobs/webhook/:platform` |
| **Applications** | `GET /api/applications`, `GET /api/applications/logs`, `GET /api/applications/export.csv`, `GET /api/applications/:id`, `GET /api/applications/:id/prep-brief`, `POST /api/applications/apply`, `POST /api/applications/run-auto-apply`, `POST /api/applications/approve-all`, `POST /api/applications/:id/approve`, `PATCH /api/applications/:id/status`, `PATCH /api/applications/:id/drafts`, `GET /api/applications/preview-payload/:jobId` |
| **Gmail Sync** | `GET /api/gmail/status`, `GET /api/gmail/oauth/url`, `GET /api/gmail/oauth/callback`, `POST /api/gmail/connect-sandbox`, `POST /api/gmail/sync`, `POST /api/gmail/simulate`, `GET /api/gmail/emails`, `GET /api/gmail/urgent-deadlines`, `PATCH /api/gmail/emails/:id/read`, `DELETE /api/gmail/disconnect` |
| **Analytics** | `GET /api/analytics` |

---

## Quick Start (Local Development)

### Prerequisites
- **Node.js** `>= 20` and **npm**

### 1. Install Dependencies & Configure Environment
```bash
npm run install:all
cp .env.example .env
```

Leave `DATABASE_URL` empty in `.env` to run with zero external database setup (embedded PGlite + automatic snapshot persistence), or supply a PostgreSQL / Supabase connection string.

### 2. Run Development Servers
```bash
npm run dev
```

- **Frontend (Vite):** `http://localhost:5173` (proxies `/api/*` to port `4000`)
- **Backend API (Express):** `http://localhost:4000`
- **Instant Demo Workspace:** Click **Explore Demo Workspace (Aarav Sharma)** on the login screen (`aarav.sharma@rolesync.dev`), or register any new isolated user account.

---

## Environment Variables (`.env.example`)

| Variable | Purpose |
| --- | --- |
| `PORT`, `CLIENT_URL`, `SERVER_URL` | API port (`4000`), CORS origin (`http://localhost:5173`), callback base URL |
| `DATABASE_URL` | PostgreSQL / Supabase URI (leave empty for embedded PGlite mode) |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_RESUME_BUCKET` | Optional Supabase JWT verification & private `resumes` Storage bucket |
| `JWT_SECRET`, `JWT_EXPIRES_IN`, `TOKEN_ENCRYPTION_KEY` | JWT signing & AES-256-GCM encryption key for OAuth tokens |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `GOOGLE_AUTH_REDIRECT_URI`, `GOOGLE_GMAIL_REDIRECT_URI` | Optional Google OAuth 2.0 credentials for Sign-In & `gmail.readonly` sync |
| `JSEARCH_API_KEY`, `JSEARCH_QUERIES`, `ENABLE_LIVE_WEB_ADAPTERS` | Optional RapidAPI JSearch key (LinkedIn/Indeed/Glassdoor) alongside public tech feeds |
| `APIFY_API_TOKEN`, `APIFY_UNSTOP_ACTOR_ID`, `APIFY_INTERNSHALA_ACTOR_ID` | Optional Apify integration for Unstop/Internshala |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `OPENAI_API_KEY`, `AI_MODEL` | Optional LLM credentials for resume parsing, pitch/outreach generation & email classification |
| `ENABLE_CRON_WORKERS`, `JOB_SWEEP_CRON`, `JOB_INGEST_CRON`, `GMAIL_SYNC_CRON`, `INGEST_WEBHOOK_SECRET` | Background worker schedules & HMAC webhook secret |

---

## Build & Test Verification

Run type-checks, production bundling, and the automated test suite (`4` suites / `8` tests covering URL reachability, domain filtering, cross-platform deduplication, expiration sweeps, honest ATS diffing, Q&A payload injection, email deadline extraction, analytics, and multi-tenant isolation):

```bash
npm run build
npm test
```

---

## Production Deployment (Supabase + Render + Vercel)

1. **Database & Storage (Supabase):**
   - Execute `/database/schema.sql` inside the Supabase SQL Editor.
   - Create a private Supabase Storage bucket named `resumes` scoped to authenticated user folders.
2. **Backend (`/server` on Render):**
   - **Root Directory:** `server`
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
   - Set `DATABASE_URL`, strong `JWT_SECRET` / `TOKEN_ENCRYPTION_KEY`, `CLIENT_URL` (your Vercel URL), `SERVER_URL` (your Render URL), and optional Google / JSearch / Gemini / OpenAI keys.
3. **Frontend (`/client` on Vercel):**
   - **Root Directory:** `client`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - Add a `vercel.json` rewrite rule forwarding `/api/:path*` to your Render backend URL.
