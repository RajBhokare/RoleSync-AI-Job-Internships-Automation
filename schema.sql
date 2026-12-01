-- ==============================================================================
-- RoleSync Database Schema (PostgreSQL / Supabase Compatible)
-- Multi-Tenant SaaS with Row-Level Security (RLS) Policies & Audit Indexes
-- ==============================================================================

-- PostgreSQL 13+ includes gen_random_uuid() in core (no extension needed)

-- Helper function compatible with both Express SET LOCAL context and Supabase JWTs
CREATE OR REPLACE FUNCTION public.current_app_user_id()
RETURNS UUID
LANGUAGE SQL
STABLE
AS $$
  SELECT COALESCE(
    NULLIF(current_setting('app.current_user_id', true), '')::uuid,
    NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
  );
$$;

-- Updated-at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ==============================================================================
-- 1. USERS
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  full_name TEXT NOT NULL,
  avatar_url TEXT,
  auth_provider TEXT NOT NULL DEFAULT 'email' CHECK (auth_provider IN ('email', 'google', 'supabase')),
  supabase_uid UUID UNIQUE,
  google_id TEXT UNIQUE,
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON public.users (LOWER(email));

DROP TRIGGER IF EXISTS trg_users_updated_at ON public.users;
CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ==============================================================================
-- 2. USER PROFILES (Academic, Eligibility, Resume & Preferences)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  phone TEXT DEFAULT '',
  degree TEXT DEFAULT 'B.Tech',
  branch TEXT DEFAULT 'Computer Science & Engineering',
  current_year TEXT DEFAULT '3rd Year',
  graduation_year INTEGER DEFAULT 2027,
  cgpa NUMERIC(4,2) DEFAULT 8.00,
  percentage NUMERIC(5,2) DEFAULT 80.00,
  has_active_backlogs BOOLEAN NOT NULL DEFAULT FALSE,
  skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  projects JSONB NOT NULL DEFAULT '[]'::jsonb,
  experience JSONB NOT NULL DEFAULT '[]'::jsonb,
  education_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  github_url TEXT DEFAULT '',
  linkedin_url TEXT DEFAULT '',
  portfolio_url TEXT DEFAULT '',
  resume_filename TEXT,
  resume_storage_path TEXT,
  resume_mime_type TEXT,
  resume_text TEXT,
  resume_parsed_json JSONB DEFAULT '{}'::jsonb,
  resume_version INTEGER NOT NULL DEFAULT 1,
  resume_updated_at TIMESTAMPTZ,
  opportunity_type TEXT NOT NULL DEFAULT 'Both' CHECK (opportunity_type IN ('Internship', 'Full-Time', 'Both')),
  work_modes JSONB NOT NULL DEFAULT '["Remote", "Hybrid"]'::jsonb,
  target_roles JSONB NOT NULL DEFAULT '["Full Stack Developer", "Software Engineer"]'::jsonb,
  preferred_cities JSONB NOT NULL DEFAULT '["Bengaluru", "Remote"]'::jsonb,
  min_stipend_monthly INTEGER NOT NULL DEFAULT 15000,
  min_ctc_annual INTEGER NOT NULL DEFAULT 600000,
  automation_mode TEXT NOT NULL DEFAULT 'auto_apply' CHECK (automation_mode IN ('auto_apply', 'queue_approval')),
  auto_apply_threshold INTEGER NOT NULL DEFAULT 85 CHECK (auto_apply_threshold BETWEEN 50 AND 100),
  auto_apply_paused BOOLEAN NOT NULL DEFAULT FALSE,
  watchlist_companies JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_profiles_user_id ON public.user_profiles (user_id);

DROP TRIGGER IF EXISTS trg_user_profiles_updated_at ON public.user_profiles;
CREATE TRIGGER trg_user_profiles_updated_at
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ==============================================================================
-- 2B. Q&A MEMORY VAULT (Reusable Application Screener Answers per Tenant)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.qa_memory_vault (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  question_key TEXT NOT NULL,
  question_variants TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  answer_text TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'custom' CHECK (
    category IN ('availability', 'compensation', 'motivation', 'work_auth', 'custom')
  ),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_user_qa_question_key UNIQUE (user_id, question_key)
);

CREATE INDEX IF NOT EXISTS idx_qa_memory_vault_user_id ON public.qa_memory_vault (user_id);

DROP TRIGGER IF EXISTS trg_qa_memory_vault_updated_at ON public.qa_memory_vault;
CREATE TRIGGER trg_qa_memory_vault_updated_at
  BEFORE UPDATE ON public.qa_memory_vault
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ==============================================================================
-- 3. JOB LISTINGS (RoleSync Multi-Platform Live & Non-Expired Aggregated Feed)
-- ==============================================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'job_opportunity_type') THEN
    CREATE TYPE public.job_opportunity_type AS ENUM ('internship', 'full_time');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'job_work_mode') THEN
    CREATE TYPE public.job_work_mode AS ENUM ('remote', 'hybrid', 'onsite');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.job_listings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dedupe_hash TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  company_name TEXT NOT NULL,
  company_logo TEXT,
  company_normalized TEXT NOT NULL DEFAULT '',
  role_normalized TEXT NOT NULL DEFAULT '',
  company_domain TEXT NOT NULL DEFAULT '',
  company_logo_color TEXT NOT NULL DEFAULT '#6366f1',
  opportunity_type public.job_opportunity_type NOT NULL,
  work_mode public.job_work_mode NOT NULL,
  locations TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  compensation TEXT NOT NULL DEFAULT 'Competitive / Not Disclosed',
  compensation_monthly_equiv INTEGER NOT NULL DEFAULT 0,
  compensation_annual_equiv INTEGER NOT NULL DEFAULT 0,
  required_skills TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  min_cgpa NUMERIC(4,2),
  no_active_backlogs_required BOOLEAN NOT NULL DEFAULT TRUE,
  eligible_batches TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  sources JSONB NOT NULL DEFAULT '[]'::jsonb,
  primary_platform TEXT NOT NULL CHECK (
    primary_platform IN (
      'linkedin',
      'unstop',
      'indeed',
      'internshala',
      'glassdoor',
      'remotive',
      'arbeitnow',
      'himalayas'
    )
  ),
  verified_apply_url TEXT NOT NULL,
  link_verified_at TIMESTAMPTZ,
  is_mock BOOLEAN NOT NULL DEFAULT FALSE,
  description_snippet TEXT NOT NULL DEFAULT '',
  posted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_job_listings_dedupe_hash ON public.job_listings (dedupe_hash);
CREATE INDEX IF NOT EXISTS idx_job_listings_posted_at ON public.job_listings (posted_at DESC);
CREATE INDEX IF NOT EXISTS idx_job_listings_expires_at ON public.job_listings (expires_at);
CREATE INDEX IF NOT EXISTS idx_job_listings_is_active_expires ON public.job_listings (is_active, expires_at);
CREATE INDEX IF NOT EXISTS idx_job_listings_primary_platform ON public.job_listings (primary_platform);
CREATE INDEX IF NOT EXISTS idx_job_listings_company_role ON public.job_listings (company_normalized, role_normalized);
CREATE INDEX IF NOT EXISTS idx_job_listings_verified_url ON public.job_listings (verified_apply_url);

-- ==============================================================================
-- 3B. SYNC RUNS (Ingestion & Expiration Sweeper Audit Log)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.sync_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  platform TEXT NOT NULL,
  fetched_count INTEGER NOT NULL DEFAULT 0,
  new_inserted INTEGER NOT NULL DEFAULT 0,
  dead_links_rejected INTEGER NOT NULL DEFAULT 0,
  expired_deactivated INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'partial', 'failed', 'skipped')),
  error_message TEXT,
  ran_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sync_runs_ran_at ON public.sync_runs (ran_at DESC);

-- ==============================================================================
-- 4. APPLICATIONS (Unified Lifecycle Pipeline per Tenant)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  job_id UUID NOT NULL REFERENCES public.job_listings(id) ON DELETE CASCADE,
  company_normalized TEXT NOT NULL,
  role_normalized TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Discovered / Queued' CHECK (
    status IN (
      'Discovered / Queued',
      'Submitted',
      'Shortlisted / OA',
      'Approved / Offer',
      'Rejected',
      'Dismissed'
    )
  ),
  apply_method TEXT NOT NULL DEFAULT 'auto_apply' CHECK (apply_method IN ('auto_apply', 'one_click', 'manual')),
  interview_round INTEGER NOT NULL DEFAULT 0,
  match_score INTEGER NOT NULL DEFAULT 0 CHECK (match_score BETWEEN 0 AND 100),
  is_eligible BOOLEAN NOT NULL DEFAULT TRUE,
  eligibility_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
  tailored_pitch TEXT NOT NULL DEFAULT '',
  outreach_draft TEXT NOT NULL DEFAULT '',
  application_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  resume_filename TEXT,
  resume_version INTEGER NOT NULL DEFAULT 1,
  applied_at TIMESTAMPTZ,
  last_status_change_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_user_job_application UNIQUE (user_id, job_id)
);

CREATE INDEX IF NOT EXISTS idx_applications_user_status ON public.applications (user_id, status);
CREATE INDEX IF NOT EXISTS idx_applications_user_company_role ON public.applications (user_id, company_normalized, role_normalized);
CREATE INDEX IF NOT EXISTS idx_applications_updated_at ON public.applications (updated_at DESC);

DROP TRIGGER IF EXISTS trg_applications_updated_at ON public.applications;
CREATE TRIGGER trg_applications_updated_at
  BEFORE UPDATE ON public.applications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ==============================================================================
-- 5. APPLICATION LOGS (Auto-Apply & Status Transition Audit Trail)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.application_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  application_id UUID REFERENCES public.applications(id) ON DELETE CASCADE,
  job_id UUID REFERENCES public.job_listings(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  message TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_application_logs_user_created ON public.application_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_application_logs_app_id ON public.application_logs (application_id);

-- ==============================================================================
-- 6. GMAIL TOKENS (Encrypted OAuth Read-Only Credentials per User)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.gmail_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  gmail_address TEXT NOT NULL,
  connection_mode TEXT NOT NULL DEFAULT 'oauth' CHECK (connection_mode IN ('oauth', 'sandbox')),
  access_token_enc TEXT,
  refresh_token_enc TEXT,
  scope TEXT NOT NULL DEFAULT 'https://www.googleapis.com/auth/gmail.readonly',
  token_expiry TIMESTAMPTZ,
  last_sync_at TIMESTAMPTZ,
  last_history_id TEXT,
  total_scanned_count INTEGER NOT NULL DEFAULT 0,
  total_filtered_noise_count INTEGER NOT NULL DEFAULT 0,
  is_connected BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gmail_tokens_user_id ON public.gmail_tokens (user_id);

DROP TRIGGER IF EXISTS trg_gmail_tokens_updated_at ON public.gmail_tokens;
CREATE TRIGGER trg_gmail_tokens_updated_at
  BEFORE UPDATE ON public.gmail_tokens
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ==============================================================================
-- 7. FILTERED EMAILS (Strictly Career-Only Emails + Linked Application ID)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.filtered_emails (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  gmail_message_id TEXT NOT NULL,
  thread_id TEXT,
  sender_name TEXT NOT NULL DEFAULT '',
  sender_email TEXT NOT NULL,
  sender_domain TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL,
  snippet TEXT NOT NULL DEFAULT '',
  body_text TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL CHECK (
    category IN (
      'APPLICATION_RECEIPT',
      'OA_ASSESSMENT',
      'INTERVIEW_INVITE',
      'OFFER_LETTER',
      'REJECTION_NOTICE'
    )
  ),
  confidence NUMERIC(4,3) NOT NULL DEFAULT 0.950,
  classification_reason TEXT NOT NULL DEFAULT '',
  detected_company TEXT NOT NULL DEFAULT '',
  detected_role TEXT NOT NULL DEFAULT '',
  linked_application_id UUID REFERENCES public.applications(id) ON DELETE SET NULL,
  status_applied_to_app TEXT,
  extracted_deadline TIMESTAMPTZ,
  deadline_label TEXT,
  action_link TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_user_gmail_message UNIQUE (user_id, gmail_message_id)
);

CREATE INDEX IF NOT EXISTS idx_filtered_emails_user_received ON public.filtered_emails (user_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_filtered_emails_linked_app ON public.filtered_emails (linked_application_id);

-- ==============================================================================
-- 8. ROW-LEVEL SECURITY (Strict Multi-Tenant Isolation)
-- ==============================================================================
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qa_memory_vault ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gmail_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.filtered_emails ENABLE ROW LEVEL SECURITY;

-- Users policy
DROP POLICY IF EXISTS users_isolation_policy ON public.users;
CREATE POLICY users_isolation_policy ON public.users
  USING (id = public.current_app_user_id())
  WITH CHECK (id = public.current_app_user_id());

-- User Profiles policy
DROP POLICY IF EXISTS user_profiles_isolation_policy ON public.user_profiles;
CREATE POLICY user_profiles_isolation_policy ON public.user_profiles
  USING (user_id = public.current_app_user_id())
  WITH CHECK (user_id = public.current_app_user_id());

-- Q&A Memory Vault policy
DROP POLICY IF EXISTS qa_memory_vault_isolation_policy ON public.qa_memory_vault;
CREATE POLICY qa_memory_vault_isolation_policy ON public.qa_memory_vault
  USING (user_id = public.current_app_user_id())
  WITH CHECK (user_id = public.current_app_user_id());

-- Job Listings policy (shared catalog readable by all authenticated tenants)
DROP POLICY IF EXISTS job_listings_read_policy ON public.job_listings;
CREATE POLICY job_listings_read_policy ON public.job_listings
  FOR SELECT USING (true);

-- Applications policy
DROP POLICY IF EXISTS applications_isolation_policy ON public.applications;
CREATE POLICY applications_isolation_policy ON public.applications
  USING (user_id = public.current_app_user_id())
  WITH CHECK (user_id = public.current_app_user_id());

-- Application Logs policy
DROP POLICY IF EXISTS application_logs_isolation_policy ON public.application_logs;
CREATE POLICY application_logs_isolation_policy ON public.application_logs
  USING (user_id = public.current_app_user_id())
  WITH CHECK (user_id = public.current_app_user_id());

-- Gmail Tokens policy
DROP POLICY IF EXISTS gmail_tokens_isolation_policy ON public.gmail_tokens;
CREATE POLICY gmail_tokens_isolation_policy ON public.gmail_tokens
  USING (user_id = public.current_app_user_id())
  WITH CHECK (user_id = public.current_app_user_id());

-- Filtered Emails policy
DROP POLICY IF EXISTS filtered_emails_isolation_policy ON public.filtered_emails;
CREATE POLICY filtered_emails_isolation_policy ON public.filtered_emails
  USING (user_id = public.current_app_user_id())
  WITH CHECK (user_id = public.current_app_user_id());

-- Note for Supabase Storage:
-- Create private bucket 'resumes' in Supabase Dashboard -> Storage, with policy:
-- (bucket_id = 'resumes' AND (storage.foldername(name))[1] = auth.uid()::text)
