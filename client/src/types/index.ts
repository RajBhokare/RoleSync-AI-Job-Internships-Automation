export type PlatformSlug =
  | 'linkedin'
  | 'unstop'
  | 'indeed'
  | 'internshala'
  | 'glassdoor'
  | 'remotive'
  | 'arbeitnow'
  | 'himalayas';
export type PlatformName =
  | 'LinkedIn'
  | 'Internshala'
  | 'Unstop'
  | 'Indeed'
  | 'Glassdoor'
  | 'Remotive'
  | 'Arbeitnow'
  | 'Himalayas';
export type JobOpportunityType = 'internship' | 'full_time';
export type JobWorkMode = 'remote' | 'hybrid' | 'onsite';
export type OpportunityType = 'Internship' | 'Full-Time';
export type ProfileOpportunityType = 'Internship' | 'Full-Time' | 'Both';
export type WorkMode = 'Remote' | 'Hybrid' | 'On-Site';
export type AutomationMode = 'auto_apply' | 'queue_approval';

export type ApplicationStatus =
  | 'Discovered / Queued'
  | 'Submitted'
  | 'Shortlisted / OA'
  | 'Approved / Offer'
  | 'Rejected'
  | 'Dismissed';

export type EmailCategory =
  | 'APPLICATION_RECEIPT'
  | 'OA_ASSESSMENT'
  | 'INTERVIEW_INVITE'
  | 'OFFER_LETTER'
  | 'REJECTION_NOTICE';

export interface JobSource {
  platform: PlatformSlug;
  external_id: string;
  apply_url: string;
  posted_at: string;
}

export interface User {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  auth_provider: 'email' | 'google' | 'supabase';
  onboarding_completed: boolean;
}

export interface ProjectEntry {
  name: string;
  description: string;
  techStack: string[];
  link?: string;
}

export interface ExperienceEntry {
  title: string;
  company: string;
  duration: string;
  highlights: string;
}

export interface EducationEntry {
  institution: string;
  degree: string;
  branch?: string;
  year?: string;
  score?: string;
}

export interface UserProfile {
  id: string;
  user_id: string;
  phone: string;
  degree: string;
  branch: string;
  current_year: string;
  graduation_year: number;
  cgpa: number;
  percentage: number;
  has_active_backlogs: boolean;
  skills: string[];
  projects: ProjectEntry[];
  experience: ExperienceEntry[];
  education_history: EducationEntry[];
  github_url: string;
  linkedin_url: string;
  portfolio_url: string;
  resume_filename: string | null;
  resume_storage_path: string | null;
  resume_mime_type: string | null;
  resume_text?: string | null;
  resume_version: number;
  resume_updated_at: string | null;
  opportunity_type: ProfileOpportunityType;
  work_modes: WorkMode[];
  target_roles: string[];
  preferred_cities: string[];
  min_stipend_monthly: number;
  min_ctc_annual: number;
  automation_mode: AutomationMode;
  auto_apply_threshold: number;
  auto_apply_paused: boolean;
  watchlist_companies?: string[];
}

export interface EligibilityBadge {
  label: string;
  tone: 'emerald' | 'indigo' | 'amber' | 'rose' | 'slate';
}

export interface EligibilityBreakdown {
  matchScore: number;
  compositePriorityScore?: number;
  eligibilityStatus?: 'eligible' | 'partial' | 'ineligible';
  watchlistBoosted?: boolean;
  isEligible: boolean;
  cgpaPassed: boolean;
  backlogPassed: boolean;
  batchMatched: boolean;
  opportunityTypeMatched: boolean;
  workModeMatched: boolean;
  compensationMatched: boolean;
  roleAligned: boolean;
  cityAligned: boolean;
  matchedSkills: string[];
  missingSkills: string[];
  badges: EligibilityBadge[];
  reasons: string[];
}

export interface InterviewPrepBrief {
  company: string;
  role: string;
  focusTopics: string[];
  technicalQuestions: string[];
  questionsToAsk: string[];
  preparationTip: string;
}

export interface AtsKeywordAnalysis {
  matchedKeywords: string[];
  missingKeywords: string[];
  resumeMatchRatio: number;
  honestSummary: string;
}

export type QaCategory = 'availability' | 'compensation' | 'motivation' | 'work_auth' | 'custom';

export interface QaVaultEntry {
  id: string;
  user_id: string;
  question_key: string;
  question_variants: string[];
  answer_text: string;
  category: QaCategory;
  updated_at: string;
}

export interface EnrichedJob {
  id: string;
  dedupe_hash: string;
  title: string;
  company_name: string;
  company_logo: string | null;
  company_domain: string;
  company_logo_color: string;
  opportunity_type: JobOpportunityType;
  work_mode: JobWorkMode;
  locations: string[];
  compensation: string;
  required_skills: string[];
  min_cgpa: number | null;
  no_active_backlogs_required: boolean;
  eligible_batches: string[];
  sources: JobSource[];
  primary_platform: PlatformSlug;
  verified_apply_url: string;
  link_verified_at: string | null;
  description_snippet: string;
  posted_at: string;
  expires_at: string;
  is_active: boolean;
  eligibility: EligibilityBreakdown;
  atsAnalysis?: AtsKeywordAnalysis;
  applicationStatus: ApplicationStatus | null;
  applicationId: string | null;
  applyMethod: string | null;
}

export interface LiveFeedResponse {
  jobs: EnrichedJob[];
  totalCount: number;
  platformCounts: Record<PlatformSlug | 'all', number>;
  lastSyncedAt: string;
  page: number;
  limit: number;
}

export interface ApplicationRecord {
  id: string;
  user_id: string;
  job_id: string;
  status: ApplicationStatus;
  apply_method: 'auto_apply' | 'one_click' | 'manual';
  interview_round?: number;
  match_score: number;
  is_eligible: boolean;
  eligibility_breakdown: EligibilityBreakdown;
  tailored_pitch: string;
  outreach_draft?: string;
  application_payload: Record<string, unknown>;
  resume_filename: string | null;
  resume_version: number;
  applied_at: string | null;
  last_status_change_at: string;
  created_at: string;
  platform: PlatformName;
  primary_platform?: PlatformSlug;
  sources?: JobSource[];
  company: string;
  company_domain: string;
  company_logo_color: string;
  role_title: string;
  opportunity_type: OpportunityType;
  work_mode: WorkMode;
  location: string;
  stipend_or_ctc_label: string;
  apply_url: string;
  posted_at: string;
  description: string;
  required_skills: string[];
  min_cgpa: number;
  eligible_batches: string[];
  email_count?: number;
  atsAnalysis?: AtsKeywordAnalysis;
}

export interface ApplicationKpis {
  newEligibleToday: number;
  autoApplied: number;
  submitted: number;
  underReviewAssessment: number;
  approvedOffers: number;
  rejected: number;
  queued: number;
  totalActive: number;
  autoApplyPaused: boolean;
}

export interface ApplicationLog {
  id: string;
  application_id: string | null;
  job_id: string | null;
  event_type: string;
  message: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface GmailConnection {
  id: string;
  gmail_address: string;
  connection_mode: 'oauth' | 'sandbox';
  scope: string;
  last_sync_at: string | null;
  total_scanned_count: number;
  total_filtered_noise_count: number;
  is_connected: boolean;
}

export interface FilteredEmail {
  id: string;
  gmail_message_id: string;
  thread_id?: string | null;
  sender_name: string;
  sender_email: string;
  sender_domain: string;
  subject: string;
  snippet: string;
  body_text: string;
  category: EmailCategory;
  confidence: number;
  classification_reason: string;
  detected_company: string;
  detected_role: string;
  linked_application_id: string | null;
  status_applied_to_app: string | null;
  extracted_deadline?: string | null;
  deadline_label?: string | null;
  action_link?: string | null;
  is_read?: boolean;
  received_at: string;
  app_status: ApplicationStatus | null;
  app_company: string | null;
  app_role: string | null;
  app_platform: PlatformName | null;
}

export interface SyncReport {
  scannedCount: number;
  keptCareerEmails: FilteredEmail[];
  excludedNoiseCount: number;
  applicationsUpdated: number;
  excludedSamples: Array<{ subject: string; sender: string; reason: string }>;
}

export interface AnalyticsSummary {
  funnel: Array<{ stage: string; count: number }>;
  platformBreakdown: Array<{
    platform: string;
    total: number;
    submitted: number;
    shortlisted: number;
    offers: number;
    rejected: number;
    responseRate: number;
  }>;
  topBlockingSkills: Array<{
    skill: string;
    blockedRolesCount: number;
    rejectedMentions: number;
    nearMatchMentions: number;
    sampleCompanies: string[];
  }>;
  totals: {
    activeLiveJobs: number;
    eligibleJobsCount: number;
    nearMatchJobsCount: number;
    responseRate: number;
  };
}
