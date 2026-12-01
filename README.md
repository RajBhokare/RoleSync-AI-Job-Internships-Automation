# RoleSync — Multi-Platform Job Aggregator, Auto-Apply Engine & Career Gmail Tracker

**RoleSync** is a production-ready, multi-tenant full-stack SaaS web application built with **React (Vite + TypeScript + Tailwind CSS + Framer Motion)**, **Node.js + Express + TypeScript**, and **PostgreSQL / Supabase (RLS + Storage)**.

---

## Core Modules

1. **Multi-Platform Live & Non-Expired Job Aggregator (`JobIngestionOrchestrator`)**
   - Strictly zero synthetic/mock jobs (`is_mock = FALSE`, `is_active = TRUE`, `expires_at > NOW()`, `verified_apply_url LIKE 'https://%'`).
   - Pluggable live adapters across **LinkedIn**, **Unstop**, **Internshala**, **Indeed**, and **Glassdoor** (via JSearch when configured, automatically backed by **Remotive**, **Arbeitnow**, and **Himalayas** live software APIs).
   - Mandatory **`verifyAndNormalizeApplyUrl()`** reachability check rejecting `>=400` responses and closed-listing HTML markers, cross-platform SHA256 deduplication, `node-cron` 30-minute expiration sweep, and 1-click **Report Dead Link** (`POST /api/jobs/:id/mark-expired`).

2. **Academic & Skill Gatekeeper + Honest ATS Keyword Analyzer**
   - Hard-gate evaluation (CGPA, active backlogs, batch graduation year, opportunity type, work mode) and weighted `0–100%` match scoring.
   - Honest keyword diff comparing job requirements against uploaded resume text (`pdf-parse`, `mammoth`) and verified profile skills (`atsAnalyzer.ts`).

3. **Flexible Auto-Apply Engine, Smart Q&A Memory Vault & Recruiter Outreach**
   - Unified **Auto | Queue | Off** engine dial, cross-platform duplicate application guard, `Concise | Technical | Direct` pitch switcher, 4-line cold outreach drafter with **Open Pre-Filled in Gmail**, **Q&A Memory Vault** (`/api/qa-vault`), and JSON Proof-of-Submission audit log.

4. **Multi-Round Lifecycle Dashboard, Noise-Free Career Gmail & Skill-Gap Analytics**
   - Drag-and-drop Kanban & Data Table tracker with round indicators (`Round 1`, `Round 2`, ...).
   - Read-only Gmail OAuth (`gmail.readonly`) two-stage filter blocking promos, OTPs, newsletters, and job-alert digests while extracting **OA / Interview deadlines** (`GET /api/gmail/urgent-deadlines`) into a live `<72h` countdown banner and auto-advancing application stages.
   - Rejection & Skill-Gap Intelligence (`GET /api/analytics`) displaying the conversion funnel, platform response rates, and Top 5 blocking skills.

---

## Repository Layout

- `/database/schema.sql` — PostgreSQL / Supabase schema, triggers, indexes, and Row-Level Security (`RLS`) policies (mirrored at `/schema.sql`).
- `/server` — Modular Express TypeScript API, cron workers, live ingestion adapters, PGlite embedded fallback + Postgres Pool client.
- `/client` — Graphite Obsidian React + Vite + Tailwind CSS + Framer Motion SaaS frontend with Light/Dark toggle and `⌘K` Command Palette.

---

## Local Development

```bash
npm run install:all
cp .env.example .env
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:4000`
- Run full test suite & production builds:
  ```bash
  npm test
  npm run build
  ```

---

## Deployment (Vercel + Render / Supabase)

1. **Database (Supabase Postgres):** Run `/database/schema.sql` in the Supabase SQL Editor and create a private Storage bucket named `resumes`.
2. **Backend (`/server` on Render):**
   - Build Command: `npm install && npm run build`
   - Start Command: `npm start`
   - Environment variables: `DATABASE_URL`, `JWT_SECRET`, `TOKEN_ENCRYPTION_KEY`, `CLIENT_URL`, `SERVER_URL`, plus optional `SUPABASE_*`, `GOOGLE_*`, `JSEARCH_API_KEY`, `GEMINI_API_KEY` / `OPENAI_API_KEY`.
3. **Frontend (`/client` on Vercel):**
   - Root Directory: `client`
   - Build Command: `npm run build`, Output Directory: `dist`
   - Configure `/api` rewrite/proxy to your Render backend URL.
