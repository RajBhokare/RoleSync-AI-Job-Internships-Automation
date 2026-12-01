export type PlatformName = 'LinkedIn' | 'Internshala' | 'Unstop' | 'Indeed' | 'Glassdoor';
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

export type EmailClassificationResult = EmailCategory | 'NON_CAREER_NOISE';

export interface User {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  auth_provider: 'email' | 'google' | 'supabase';
  onboarding_completed: boolean;
  created_at: string;
  updated_at: string;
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
  resume_text: string | null;
  resume_parsed_json: Record<string, unknown>;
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
  created_at: string;
  updated_at: string;
}

export interface JobListing {
  id: string;
  platform: PlatformName;
  platform_job_id: string;
  company: string;
  company_normalized: string;
  company_domain: string;
  company_logo_color: string;
  role_title: string;
  role_normalized: string;
  opportunity_type: OpportunityType;
  work_mode: WorkMode;
  location: string;
  stipend_or_ctc_label: string;
  compensation_monthly_equiv: number;
  compensation_annual_equiv: number;
  min_cgpa: number;
  no_active_backlogs_required: boolean;
  eligible_batches: number[];
  required_skills: string[];
  preferred_skills: string[];
  description: string;
  apply_url: string;
  source_metadata: Record<string, unknown>;
  posted_at: string;
  ingested_at: string;
}

export interface EligibilityBadge {
  label: string;
  tone: 'emerald' | 'indigo' | 'amber' | 'rose' | 'slate';
}

export interface EligibilityBreakdown {
  matchScore: number;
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

export interface Application {
  id: string;
  user_id: string;
  job_id: string;
  company_normalized: string;
  role_normalized: string;
  status: ApplicationStatus;
  apply_method: 'auto_apply' | 'one_click' | 'manual';
  match_score: number;
  is_eligible: boolean;
  eligibility_breakdown: EligibilityBreakdown;
  tailored_pitch: string;
  application_payload: Record<string, unknown>;
  resume_filename: string | null;
  resume_version: number;
  applied_at: string | null;
  last_status_change_at: string;
  created_at: string;
  updated_at: string;
}

export interface ApplicationLog {
  id: string;
  user_id: string;
  application_id: string | null;
  job_id: string | null;
  event_type: string;
  message: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface FilteredEmail {
  id: string;
  user_id: string;
  gmail_message_id: string;
  thread_id: string | null;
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
  received_at: string;
  created_at: string;
}
