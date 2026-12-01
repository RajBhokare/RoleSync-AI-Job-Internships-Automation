# RoleSync (ApplyPulse) — Multi-Platform Live & Non-Expired Job Aggregator, Auto-Apply & Filtered Gmail Tracker

**RoleSync** is a production-ready, multi-tenant full-stack SaaS web application built with **React (Vite + TypeScript + Tailwind CSS + Framer Motion)** and **Node.js + Express + PostgreSQL / Supabase**.

---

## Core Capabilities

1. **Zero-Mock Multi-Platform Live & Non-Expired Job Aggregator (`RoleSync`)**
   - **Zero Synthetic / Mock Listings:** Every job displayed in the Live Opportunities Feed is a real external posting fetched live and verified before storage (`is_mock = FALSE`, `verified_apply_url LIKE 'https://%'`, `expires_at > NOW()`, `is_active = TRUE`).
   - **Live URL Reachability Validator (`urlVerifier.ts`):** Normalizes relative URLs, strips tracking parameters, executes live HTTP reachability checks (5s timeout), rejects HTTP `>= 400` (`403`, `404`, `410`, `500`), and filters out closed-listing HTML markers (`"application closed"`, `"no longer accepting"`, `"opportunity has expired"`, `"page not found"`).
   - **Domain Relevance Filter (`domainFilter.ts`):** Excludes non-technical postings (logistics, sales, hospitality, patient safety, etc.) unless aligned with the user's configured target domains/skills.
   - **Pluggable Live Adapters (`/server/src/services/ingestion/`):**
     - `unstopAdapter.ts`: Live Unstop open tech/software internships & jobs (`end_regn_dt > NOW()`, canonical `https://unstop.com/...` URLs).
     - `internshalaAdapter.ts`: Live Internshala tech internships & software jobs (`cheerio` parser, canonical `https://internshala.com/...` URLs).
     - `globalJobsAdapter.ts`: RapidAPI JSearch (`JSEARCH_API_KEY`) for LinkedIn, Indeed, and Glassdoor when configured; automatically falls back to free public tech APIs (**Remotive**, **Arbeitnow**, and **Himalayas**) when no JSearch key is present.
     - `upsertJobListing.ts` & `expirationSweeper.ts`: SHA256 `dedupe_hash` deduplication + `node-cron` 30-minute expiration sweeper + 2-hour incremental sync.
   - **REST APIs (`/server/src/routes/jobs.ts`):**
     - `GET /api/jobs/live`: Filterable by `platform`, `type`, `workMode`, `search`, `sort` (`newest | expiring_soon`), `hideIneligible`, `page`, and `limit`.
     - `POST /api/jobs/sync`: Triggers live multi-platform fetch, URL verification, and expiration sweep.
     - `POST /api/jobs/:id/mark-expired`: Allows users to report a dead/closed link and deactivate it immediately.

2. **Multi-Tenant Authentication & Smart Onboarding Wizard (Module A)**
   - Email/Password registration & login (`bcryptjs` + JWT), Google OAuth 2.0 Sign-In, and Supabase JWT support.
   - Drag-and-drop **PDF / DOCX / TXT Resume Uploader & Parser** (`pdf-parse`, `mammoth`, optional Gemini/OpenAI LLM extraction with deterministic NLP fallback).

3. **Real-Time Eligibility Engine, Auto-Apply, Kanban Tracker & Filtered Gmail (Modules B–E)**
   - 0–100% eligibility scoring, 3-sentence tailored pitch generation, cross-platform duplicate prevention, drag-and-drop Kanban / Table tracker, Application Detail Drawer, and read-only Career Gmail sync that discards promos, OTPs, and newsletters.

---

## Quick Start

```bash
npm run install:all
cp .env.example .env
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:4000`
- Run tests & build: `npm test && npm run build`
