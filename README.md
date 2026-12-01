# ApplyPulse — Multi-Platform Job Aggregator, Auto-Apply & Filtered Gmail Tracker

**ApplyPulse** is a production-ready, multi-tenant full-stack SaaS web application built with **React (Vite + TypeScript + Tailwind CSS + Framer Motion)** and **Node.js + Express + PostgreSQL / Supabase**.

---

## Core Capabilities

1. **Multi-Tenant Authentication & Smart Onboarding Wizard (Module A)**
   - Email/Password registration & login (`bcryptjs` + JWT) plus Google OAuth 2.0 Sign-In (and Supabase JWT support).
   - Drag-and-drop **PDF / DOCX / TXT Resume Uploader & Parser** (`pdf-parse`, `mammoth`, optional Gemini/OpenAI LLM extraction with deterministic NLP fallback) that populates editable academic, skill, project, experience, and link fields.
   - Configurable academic cutoffs (CGPA, graduation batch, active backlogs), work mode preferences, and **Auto-Apply (≥85% Match)** vs. **Queue for 1-Click Approval** controls.

2. **Multi-Platform Opportunity Aggregator & Real-Time Eligibility Engine (Module B)**
   - Aggregates jobs across **LinkedIn, Internshala, Unstop, Indeed, and Glassdoor** sorted by **"Just Posted / Xm ago"** freshness.
   - Evaluates every listing 0–100% against CGPA cutoff, active backlogs, batch, skill aliases (`ReactJS ↔ React`, `Postgres ↔ PostgreSQL`), and work mode preferences with visual pills (`100% Eligible`, `Batch Match`, `Remote Match`, `Missing: [Skill]`).
   - Modular `JobIngestionService` with `node-cron` polling workers, HMAC/secret-verified webhook endpoint (`POST /api/jobs/webhook/:platform`), and platform deduplication.

3. **Automated Application Engine & Queue (Module C)**
   - Standardized profile-to-payload mapper, tailored 3-sentence role-specific pitch generator, cross-platform duplicate application prevention, global Pause/Resume toggle, 1-click approvals, and live execution logs.

4. **Unified Application Lifecycle Dashboard (Module D)**
   - Top KPI Summary Bar (`New Eligible Today`, `Auto-Applied`, `Submitted`, `Under Review / Assessment`, `Approved / Offers`, `Rejected`).
   - Toggle between drag-and-drop **Kanban Pipeline Board** and **Filterable Data Table** across `Discovered / Queued`, `Submitted`, `Shortlisted / OA`, `Approved / Offer`, and `Rejected`.
   - Slide-over **Application Detail Drawer** with full eligibility breakdown, submitted pitch/resume version, audit timeline, and linked career emails.

5. **Noise-Free Filtered Gmail Integration (Module E)**
   - Read-only Gmail OAuth (`gmail.readonly`) + encrypted token storage (`AES-256-GCM`) and Sandbox mode for instant local testing.
   - Two-stage **Strict Career-Only Email Classifier** keeps only `APPLICATION_RECEIPT`, `OA_ASSESSMENT`, `INTERVIEW_INVITE`, `OFFER_LETTER`, and `REJECTION_NOTICE`, strictly discarding promos, OTPs, newsletters, bank alerts, and job-alert digests.
   - Automatically matches company domains/names to dashboard applications and updates Kanban statuses in real time.

---

## Quick Start

### 1. Install Dependencies
```bash
npm run install:all
```

### 2. Configure Environment (Optional for Local Out-of-the-Box Run)
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
- **Zero-config local mode:** Leaving `DATABASE_URL` empty automatically runs **embedded PostgreSQL (`@electric-sql/pglite`)** persisted to `server/data/pgdata` executing the exact `schema.sql` PostgreSQL DDL & RLS policies.
- **Supabase / External PostgreSQL:** Set `DATABASE_URL` (and optionally `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) and run `schema.sql` against your database.
- **Google OAuth & Gmail API:** Add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env` (or use the built-in Sandbox mode locally).

### 3. Start Full-Stack Dev Server
```bash
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:4000`
- Pre-seeded Demo Account button is available directly on the login screen (`aarav.sharma@applypulse.dev` / `DemoPass123!`), or register a fresh isolated account to walk through the Onboarding Wizard.

### 4. Run Tests & Production Build
```bash
npm test
npm run build
```
