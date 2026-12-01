import { db } from '../db/client.js';
import type { JobListing, OpportunityType, PlatformName, WorkMode } from '../types/domain.js';
import { normalizeCompany, normalizeRole } from '../utils/crypto.js';

export interface IngestJobInput {
  platform: PlatformName;
  platform_job_id: string;
  company: string;
  company_domain?: string;
  company_logo_color?: string;
  role_title: string;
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
  preferred_skills?: string[];
  description: string;
  apply_url: string;
  posted_at?: string;
  source_metadata?: Record<string, unknown>;
}

export interface PlatformAdapter {
  platform: PlatformName;
  fetchLatestListings(): Promise<IngestJobInput[]>;
}

function minsAgoIso(mins: number): string {
  return new Date(Date.now() - mins * 60_000).toISOString();
}

export const INITIAL_SEED_JOBS: Array<Omit<IngestJobInput, 'posted_at'> & { minsAgo: number }> = [
  {
    platform: 'LinkedIn',
    platform_job_id: 'li-40918273',
    company: 'Razorpay',
    company_domain: 'razorpay.com',
    company_logo_color: '#3b82f6',
    role_title: 'Software Engineering Intern (Full Stack)',
    opportunity_type: 'Internship',
    work_mode: 'Hybrid',
    location: 'Bengaluru, India',
    stipend_or_ctc_label: '₹45,000 / mo',
    compensation_monthly_equiv: 45000,
    compensation_annual_equiv: 540000,
    min_cgpa: 7.5,
    no_active_backlogs_required: true,
    eligible_batches: [2026, 2027],
    required_skills: ['React', 'TypeScript', 'Node.js', 'PostgreSQL'],
    preferred_skills: ['Docker', 'Redis'],
    description:
      'Build high-throughput merchant payment dashboards and real-time settlement APIs with React, TypeScript, Node.js, and PostgreSQL. Work closely with platform architects on sub-100ms checkout experiences.',
    apply_url: 'https://www.linkedin.com/jobs/view/40918273',
    minsAgo: 1,
  },
  {
    platform: 'Internshala',
    platform_job_id: 'is-992014',
    company: 'Zepto',
    company_domain: 'zeptonow.com',
    company_logo_color: '#8b5cf6',
    role_title: 'Frontend Engineering Intern',
    opportunity_type: 'Internship',
    work_mode: 'Remote',
    location: 'Remote (India)',
    stipend_or_ctc_label: '₹35,000 / mo',
    compensation_monthly_equiv: 35000,
    compensation_annual_equiv: 420000,
    min_cgpa: 7.0,
    no_active_backlogs_required: true,
    eligible_batches: [2026, 2027, 2028],
    required_skills: ['React', 'TypeScript', 'Tailwind CSS', 'REST APIs'],
    preferred_skills: ['Next.js', 'Git'],
    description:
      'Own responsive storefront components, real-time cart sync flows, and performance optimization for quick-commerce web apps reaching millions of daily users.',
    apply_url: 'https://internshala.com/internship/detail/zepto-frontend-992014',
    minsAgo: 4,
  },
  {
    platform: 'Unstop',
    platform_job_id: 'un-774120',
    company: 'Flipkart',
    company_domain: 'flipkart.com',
    company_logo_color: '#f59e0b',
    role_title: 'SDE Intern — GRiD Campus Track',
    opportunity_type: 'Internship',
    work_mode: 'Hybrid',
    location: 'Bengaluru, India',
    stipend_or_ctc_label: '₹60,000 / mo',
    compensation_monthly_equiv: 60000,
    compensation_annual_equiv: 720000,
    min_cgpa: 7.5,
    no_active_backlogs_required: true,
    eligible_batches: [2026, 2027],
    required_skills: ['Java', 'Data Structures & Algorithms', 'SQL', 'REST APIs'],
    preferred_skills: ['Spring Boot', 'Docker'],
    description:
      'Solve distributed supply-chain and inventory forecasting problems at scale. Includes mentorship from Staff Engineers and PPO evaluation upon completion.',
    apply_url: 'https://unstop.com/internships/flipkart-grid-sde-774120',
    minsAgo: 8,
  },
  {
    platform: 'Indeed',
    platform_job_id: 'ind-5521908',
    company: 'Atlassian',
    company_domain: 'atlassian.com',
    company_logo_color: '#2563eb',
    role_title: 'Associate Full Stack Engineer',
    opportunity_type: 'Full-Time',
    work_mode: 'Remote',
    location: 'Remote (Bengaluru Hub)',
    stipend_or_ctc_label: '₹24 LPA',
    compensation_monthly_equiv: 200000,
    compensation_annual_equiv: 2400000,
    min_cgpa: 7.5,
    no_active_backlogs_required: true,
    eligible_batches: [2025, 2026, 2027],
    required_skills: ['React', 'TypeScript', 'Node.js', 'REST APIs', 'AWS'],
    preferred_skills: ['GraphQL', 'Docker'],
    description:
      'Join Jira Cloud platform teams building collaborative developer tools used by 300k+ teams globally. Remote-first Team Anywhere culture.',
    apply_url: 'https://in.indeed.com/viewjob?jk=ind-5521908',
    minsAgo: 12,
  },
  {
    platform: 'Glassdoor',
    platform_job_id: 'gd-8812031',
    company: 'Postman',
    company_domain: 'postman.com',
    company_logo_color: '#f97316',
    role_title: 'Backend Platform Intern',
    opportunity_type: 'Internship',
    work_mode: 'Remote',
    location: 'Remote',
    stipend_or_ctc_label: '₹50,000 / mo',
    compensation_monthly_equiv: 50000,
    compensation_annual_equiv: 600000,
    min_cgpa: 7.0,
    no_active_backlogs_required: true,
    eligible_batches: [2026, 2027],
    required_skills: ['Node.js', 'TypeScript', 'PostgreSQL', 'REST APIs'],
    preferred_skills: ['Redis', 'Docker'],
    description:
      'Architect scalable API testing runners, workspace sync pipelines, and telemetry ingestion APIs with Node.js and PostgreSQL.',
    apply_url: 'https://www.glassdoor.co.in/job-listing/postman-backend-8812031',
    minsAgo: 17,
  },
  {
    platform: 'LinkedIn',
    platform_job_id: 'li-40918890',
    company: 'Stripe',
    company_domain: 'stripe.com',
    company_logo_color: '#6366f1',
    role_title: 'Software Engineer Intern (Payments)',
    opportunity_type: 'Internship',
    work_mode: 'Hybrid',
    location: 'Bengaluru, India',
    stipend_or_ctc_label: '₹85,000 / mo',
    compensation_monthly_equiv: 85000,
    compensation_annual_equiv: 1020000,
    min_cgpa: 8.0,
    no_active_backlogs_required: true,
    eligible_batches: [2026, 2027],
    required_skills: ['TypeScript', 'React', 'Node.js', 'SQL', 'System Design'],
    preferred_skills: ['Go', 'AWS'],
    description:
      'Build resilient financial infrastructure powering internet commerce. Work with API design leaders on idempotent ledger workflows and merchant SDKs.',
    apply_url: 'https://www.linkedin.com/jobs/view/40918890',
    minsAgo: 23,
  },
  {
    platform: 'Internshala',
    platform_job_id: 'is-992199',
    company: 'Groww',
    company_domain: 'groww.in',
    company_logo_color: '#10b981',
    role_title: 'Product Engineering Intern (React & Node)',
    opportunity_type: 'Internship',
    work_mode: 'On-Site',
    location: 'Bengaluru, India',
    stipend_or_ctc_label: '₹40,000 / mo',
    compensation_monthly_equiv: 40000,
    compensation_annual_equiv: 480000,
    min_cgpa: 7.0,
    no_active_backlogs_required: true,
    eligible_batches: [2026, 2027],
    required_skills: ['React', 'JavaScript', 'Node.js', 'MongoDB'],
    preferred_skills: ['TypeScript', 'Redis'],
    description:
      'Ship portfolio analytics and real-time equity market widgets for retail investors across India.',
    apply_url: 'https://internshala.com/internship/detail/groww-product-992199',
    minsAgo: 31,
  },
  {
    platform: 'Unstop',
    platform_job_id: 'un-774519',
    company: 'Swiggy',
    company_domain: 'swiggy.in',
    company_logo_color: '#fb923c',
    role_title: 'AI & LLM Engineering Intern',
    opportunity_type: 'Internship',
    work_mode: 'Remote',
    location: 'Remote (India)',
    stipend_or_ctc_label: '₹45,000 / mo',
    compensation_monthly_equiv: 45000,
    compensation_annual_equiv: 540000,
    min_cgpa: 7.5,
    no_active_backlogs_required: true,
    eligible_batches: [2026, 2027],
    required_skills: ['Python', 'LLMs', 'FastAPI', 'PostgreSQL'],
    preferred_skills: ['LangChain', 'Docker'],
    description:
      'Develop retrieval-augmented search ranking and natural language menu discovery agents serving millions of daily orders.',
    apply_url: 'https://unstop.com/internships/swiggy-ai-llm-774519',
    minsAgo: 42,
  },
  {
    platform: 'Indeed',
    platform_job_id: 'ind-5522310',
    company: 'CRED',
    company_domain: 'cred.club',
    company_logo_color: '#334155',
    role_title: 'Backend Developer Intern',
    opportunity_type: 'Internship',
    work_mode: 'On-Site',
    location: 'Bengaluru, India',
    stipend_or_ctc_label: '₹55,000 / mo',
    compensation_monthly_equiv: 55000,
    compensation_annual_equiv: 660000,
    min_cgpa: 7.5,
    no_active_backlogs_required: true,
    eligible_batches: [2026, 2027],
    required_skills: ['Java', 'Spring Boot', 'PostgreSQL', 'Redis'],
    preferred_skills: ['Kafka', 'Docker'],
    description:
      'Design low-latency reward ledger microservices and high-concurrency event pipelines.',
    apply_url: 'https://in.indeed.com/viewjob?jk=ind-5522310',
    minsAgo: 54,
  },
  {
    platform: 'Glassdoor',
    platform_job_id: 'gd-8812490',
    company: 'Vercel',
    company_domain: 'vercel.com',
    company_logo_color: '#64748b',
    role_title: 'Developer Experience Engineer (New Grad)',
    opportunity_type: 'Full-Time',
    work_mode: 'Remote',
    location: 'Remote (Global)',
    stipend_or_ctc_label: '₹28 LPA',
    compensation_monthly_equiv: 233000,
    compensation_annual_equiv: 2800000,
    min_cgpa: 7.0,
    no_active_backlogs_required: false,
    eligible_batches: [2025, 2026, 2027],
    required_skills: ['Next.js', 'React', 'TypeScript', 'Node.js'],
    preferred_skills: ['Tailwind CSS', 'PostgreSQL'],
    description:
      'Build starter templates, edge middleware tooling, and developer SDKs for modern full-stack web teams.',
    apply_url: 'https://www.glassdoor.co.in/job-listing/vercel-dx-8812490',
    minsAgo: 68,
  },
  {
    platform: 'LinkedIn',
    platform_job_id: 'li-40919300',
    company: 'Zomato',
    company_domain: 'zomato.com',
    company_logo_color: '#ef4444',
    role_title: 'Full Stack Developer Intern',
    opportunity_type: 'Internship',
    work_mode: 'Hybrid',
    location: 'Gurugram, Delhi NCR',
    stipend_or_ctc_label: '₹35,000 / mo',
    compensation_monthly_equiv: 35000,
    compensation_annual_equiv: 420000,
    min_cgpa: 7.0,
    no_active_backlogs_required: true,
    eligible_batches: [2026, 2027],
    required_skills: ['React', 'Node.js', 'TypeScript', 'MySQL'],
    preferred_skills: ['Redis', 'AWS'],
    description:
      'Contribute to restaurant partner portals, order tracking views, and real-time kitchen availability APIs.',
    apply_url: 'https://www.linkedin.com/jobs/view/40919300',
    minsAgo: 85,
  },
  {
    platform: 'Internshala',
    platform_job_id: 'is-992405',
    company: 'LinearLabs',
    company_domain: 'linearlabs.io',
    company_logo_color: '#06b6d4',
    role_title: 'React & Tailwind UI Engineering Intern',
    opportunity_type: 'Internship',
    work_mode: 'Remote',
    location: 'Remote',
    stipend_or_ctc_label: '₹25,000 / mo',
    compensation_monthly_equiv: 25000,
    compensation_annual_equiv: 300000,
    min_cgpa: 6.5,
    no_active_backlogs_required: false,
    eligible_batches: [2026, 2027, 2028],
    required_skills: ['React', 'Tailwind CSS', 'TypeScript', 'Git'],
    preferred_skills: ['Figma', 'UI/UX'],
    description:
      'Craft crisp design-system primitives, keyboard-first workflow drawers, and animated data visualizations.',
    apply_url: 'https://internshala.com/internship/detail/linearlabs-ui-992405',
    minsAgo: 105,
  },
  {
    platform: 'Unstop',
    platform_job_id: 'un-774888',
    company: 'Microsoft',
    company_domain: 'microsoft.com',
    company_logo_color: '#0ea5e9',
    role_title: 'Software Engineer Intern (Engage)',
    opportunity_type: 'Internship',
    work_mode: 'Hybrid',
    location: 'Hyderabad, India',
    stipend_or_ctc_label: '₹1,25,000 / mo',
    compensation_monthly_equiv: 125000,
    compensation_annual_equiv: 1500000,
    min_cgpa: 8.5,
    no_active_backlogs_required: true,
    eligible_batches: [2027],
    required_skills: ['Data Structures & Algorithms', 'C++', 'Python', 'System Design'],
    preferred_skills: ['Azure', 'TypeScript'],
    description:
      'Work on cloud developer productivity, distributed telemetry services, and AI copilot extensions across Microsoft Hyderabad IDC.',
    apply_url: 'https://unstop.com/internships/microsoft-engage-774888',
    minsAgo: 125,
  },
  {
    platform: 'Indeed',
    platform_job_id: 'ind-5523001',
    company: 'Supabase',
    company_domain: 'supabase.com',
    company_logo_color: '#10b981',
    role_title: 'Junior Postgres & TypeScript Engineer',
    opportunity_type: 'Full-Time',
    work_mode: 'Remote',
    location: 'Remote (Async Global)',
    stipend_or_ctc_label: '₹22 LPA',
    compensation_monthly_equiv: 183000,
    compensation_annual_equiv: 2200000,
    min_cgpa: 6.5,
    no_active_backlogs_required: false,
    eligible_batches: [2025, 2026, 2027],
    required_skills: ['PostgreSQL', 'TypeScript', 'Node.js', 'React'],
    preferred_skills: ['Docker', 'Supabase'],
    description:
      'Improve Postgres developer studio, SQL editor ergonomics, and Row-Level Security tooling for hundreds of thousands of developers.',
    apply_url: 'https://in.indeed.com/viewjob?jk=ind-5523001',
    minsAgo: 150,
  },
  {
    platform: 'Glassdoor',
    platform_job_id: 'gd-8813012',
    company: 'Swiggy',
    company_domain: 'swiggy.in',
    company_logo_color: '#f97316',
    role_title: 'Associate Software Engineer — Data',
    opportunity_type: 'Full-Time',
    work_mode: 'Hybrid',
    location: 'Bengaluru, India',
    stipend_or_ctc_label: '₹16 LPA',
    compensation_monthly_equiv: 133000,
    compensation_annual_equiv: 1600000,
    min_cgpa: 7.5,
    no_active_backlogs_required: true,
    eligible_batches: [2025, 2026],
    required_skills: ['Python', 'SQL', 'PostgreSQL', 'AWS'],
    preferred_skills: ['Docker', 'Machine Learning'],
    description:
      'Build real-time ETA prediction feature stores and analytics ETL workflows powering hyperlocal delivery logistics.',
    apply_url: 'https://www.glassdoor.co.in/job-listing/swiggy-data-8813012',
    minsAgo: 180,
  },
  {
    platform: 'LinkedIn',
    platform_job_id: 'li-40920111',
    company: 'Uber',
    company_domain: 'uber.com',
    company_logo_color: '#1e293b',
    role_title: 'SWE Intern — Real-Time Dispatch',
    opportunity_type: 'Internship',
    work_mode: 'Hybrid',
    location: 'Hyderabad, India',
    stipend_or_ctc_label: '₹90,000 / mo',
    compensation_monthly_equiv: 90000,
    compensation_annual_equiv: 1080000,
    min_cgpa: 8.8,
    no_active_backlogs_required: true,
    eligible_batches: [2026, 2027],
    required_skills: ['Go', 'Kubernetes', 'Data Structures & Algorithms', 'System Design'],
    preferred_skills: ['PostgreSQL', 'Redis'],
    description:
      'Optimize high-throughput geospatial matching engines handling millions of concurrent trip requests.',
    apply_url: 'https://www.linkedin.com/jobs/view/40920111',
    minsAgo: 210,
  },
  {
    platform: 'Internshala',
    platform_job_id: 'is-993012',
    company: 'Meesho',
    company_domain: 'meesho.com',
    company_logo_color: '#ec4899',
    role_title: 'Full Stack Engineering Intern',
    opportunity_type: 'Internship',
    work_mode: 'Remote',
    location: 'Remote (India)',
    stipend_or_ctc_label: '₹32,000 / mo',
    compensation_monthly_equiv: 32000,
    compensation_annual_equiv: 384000,
    min_cgpa: 7.0,
    no_active_backlogs_required: true,
    eligible_batches: [2026, 2027],
    required_skills: ['React', 'Node.js', 'Express.js', 'SQL'],
    preferred_skills: ['TypeScript', 'Docker'],
    description:
      'Build seller catalog automation tools and image moderation dashboards for social commerce entrepreneurs.',
    apply_url: 'https://internshala.com/internship/detail/meesho-fullstack-993012',
    minsAgo: 245,
  },
  {
    platform: 'Unstop',
    platform_job_id: 'un-775210',
    company: 'PhonePe',
    company_domain: 'phonepe.com',
    company_logo_color: '#7c3aed',
    role_title: 'Graduate Software Engineer',
    opportunity_type: 'Full-Time',
    work_mode: 'On-Site',
    location: 'Pune, India',
    stipend_or_ctc_label: '₹19 LPA',
    compensation_monthly_equiv: 158000,
    compensation_annual_equiv: 1900000,
    min_cgpa: 7.5,
    no_active_backlogs_required: true,
    eligible_batches: [2025, 2026],
    required_skills: ['Java', 'REST APIs', 'MySQL', 'Data Structures & Algorithms'],
    preferred_skills: ['Spring Boot', 'Kafka'],
    description:
      'Develop mission-critical UPI switching services and fraud detection rules with 99.99% uptime SLAs.',
    apply_url: 'https://unstop.com/jobs/phonepe-grad-sde-775210',
    minsAgo: 290,
  },
  {
    platform: 'Indeed',
    platform_job_id: 'ind-5524112',
    company: 'Figma',
    company_domain: 'figma.com',
    company_logo_color: '#a855f7',
    role_title: 'Frontend Systems Intern',
    opportunity_type: 'Internship',
    work_mode: 'Remote',
    location: 'Remote',
    stipend_or_ctc_label: '₹70,000 / mo',
    compensation_monthly_equiv: 70000,
    compensation_annual_equiv: 840000,
    min_cgpa: 7.5,
    no_active_backlogs_required: true,
    eligible_batches: [2026, 2027],
    required_skills: ['TypeScript', 'React', 'HTML/CSS', 'UI/UX'],
    preferred_skills: ['Figma', 'Tailwind CSS'],
    description:
      'Enhance collaborative canvas plugins, accessibility tooling, and multiplayer design inspection workflows.',
    apply_url: 'https://in.indeed.com/viewjob?jk=ind-5524112',
    minsAgo: 320,
  },
  {
    platform: 'Glassdoor',
    platform_job_id: 'gd-8814222',
    company: 'Razorpay',
    company_domain: 'razorpay.com',
    company_logo_color: '#3b82f6',
    role_title: 'Software Engineering Intern (Full Stack)',
    opportunity_type: 'Internship',
    work_mode: 'Hybrid',
    location: 'Bengaluru, India',
    stipend_or_ctc_label: '₹45,000 / mo',
    compensation_monthly_equiv: 45000,
    compensation_annual_equiv: 540000,
    min_cgpa: 7.5,
    no_active_backlogs_required: true,
    eligible_batches: [2026, 2027],
    required_skills: ['React', 'TypeScript', 'Node.js', 'PostgreSQL'],
    preferred_skills: ['Docker'],
    description:
      'Mirror Glassdoor listing for Razorpay Full Stack Intern — great test for cross-platform duplicate application prevention!',
    apply_url: 'https://www.glassdoor.co.in/job-listing/razorpay-fullstack-8814222',
    minsAgo: 350,
  },
];

// Dynamic newly posted jobs pool for real-time polling / cron simulation
const LIVE_STREAM_POOL: Omit<IngestJobInput, 'platform_job_id' | 'posted_at'>[] = [
  {
    platform: 'LinkedIn',
    company: 'Linear',
    company_domain: 'linear.app',
    company_logo_color: '#6366f1',
    role_title: 'Product Engineering Intern',
    opportunity_type: 'Internship',
    work_mode: 'Remote',
    location: 'Remote (Global)',
    stipend_or_ctc_label: '₹65,000 / mo',
    compensation_monthly_equiv: 65000,
    compensation_annual_equiv: 780000,
    min_cgpa: 7.0,
    no_active_backlogs_required: true,
    eligible_batches: [2026, 2027],
    required_skills: ['TypeScript', 'React', 'PostgreSQL', 'Node.js'],
    preferred_skills: ['GraphQL', 'Tailwind CSS'],
    description:
      'Work on instant sync-engine UI primitives and keyboard-centric issue workflows with minimal latency.',
    apply_url: 'https://www.linkedin.com/jobs/view/linear-live',
  },
  {
    platform: 'Internshala',
    company: 'BrowserStack',
    company_domain: 'browserstack.com',
    company_logo_color: '#f59e0b',
    role_title: 'Full Stack Developer Intern',
    opportunity_type: 'Internship',
    work_mode: 'Remote',
    location: 'Remote (Mumbai Hub)',
    stipend_or_ctc_label: '₹40,000 / mo',
    compensation_monthly_equiv: 40000,
    compensation_annual_equiv: 480000,
    min_cgpa: 7.0,
    no_active_backlogs_required: true,
    eligible_batches: [2026, 2027],
    required_skills: ['React', 'Node.js', 'TypeScript', 'REST APIs'],
    preferred_skills: ['Docker', 'CI/CD'],
    description:
      'Build real-device cloud testing consoles and live session streaming controls for QA engineering teams.',
    apply_url: 'https://internshala.com/internship/detail/browserstack-live',
  },
  {
    platform: 'Unstop',
    company: 'Zerodha',
    company_domain: 'zerodha.com',
    company_logo_color: '#0ea5e9',
    role_title: 'Backend & Systems Intern',
    opportunity_type: 'Internship',
    work_mode: 'Hybrid',
    location: 'Bengaluru, India',
    stipend_or_ctc_label: '₹50,000 / mo',
    compensation_monthly_equiv: 50000,
    compensation_annual_equiv: 600000,
    min_cgpa: 7.0,
    no_active_backlogs_required: false,
    eligible_batches: [2026, 2027],
    required_skills: ['PostgreSQL', 'Python', 'REST APIs', 'Linux'],
    preferred_skills: ['Go', 'Redis'],
    description:
      'Contribute to high-reliability order routing analytics and open-source financial telemetry infrastructure.',
    apply_url: 'https://unstop.com/internships/zerodha-systems-live',
  },
  {
    platform: 'Indeed',
    company: 'Cloudflare',
    company_domain: 'cloudflare.com',
    company_logo_color: '#f97316',
    role_title: 'Systems & Edge Software Intern',
    opportunity_type: 'Internship',
    work_mode: 'Remote',
    location: 'Remote',
    stipend_or_ctc_label: '₹75,000 / mo',
    compensation_monthly_equiv: 75000,
    compensation_annual_equiv: 900000,
    min_cgpa: 7.5,
    no_active_backlogs_required: true,
    eligible_batches: [2026, 2027],
    required_skills: ['TypeScript', 'Node.js', 'REST APIs', 'SQL'],
    preferred_skills: ['Rust', 'Linux'],
    description:
      'Develop serverless edge runtime bindings, analytics workers, and zero-trust developer dashboards.',
    apply_url: 'https://in.indeed.com/viewjob?jk=cloudflare-live',
  },
  {
    platform: 'Glassdoor',
    company: 'Notion',
    company_domain: 'notion.so',
    company_logo_color: '#475569',
    role_title: 'Full Stack Product Engineer',
    opportunity_type: 'Full-Time',
    work_mode: 'Hybrid',
    location: 'Hyderabad, India',
    stipend_or_ctc_label: '₹26 LPA',
    compensation_monthly_equiv: 216000,
    compensation_annual_equiv: 2600000,
    min_cgpa: 7.5,
    no_active_backlogs_required: true,
    eligible_batches: [2025, 2026, 2027],
    required_skills: ['React', 'TypeScript', 'PostgreSQL', 'Node.js'],
    preferred_skills: ['LLMs', 'Tailwind CSS'],
    description:
      'Build AI-native workspace blocks, real-time collaborative databases, and knowledge graph search features.',
    apply_url: 'https://www.glassdoor.co.in/job-listing/notion-fullstack-live',
  },
];

let streamCursor = 0;

class CuratedPlatformAdapter implements PlatformAdapter {
  constructor(public platform: PlatformName) {}

  async fetchLatestListings(): Promise<IngestJobInput[]> {
    const candidates = LIVE_STREAM_POOL.filter((item) => item.platform === this.platform);
    if (candidates.length === 0) return [];
    const pick = candidates[streamCursor % candidates.length];
    const stamp = Date.now();
    return [
      {
        ...pick,
        platform_job_id: `${this.platform.toLowerCase()}-live-${stamp}-${streamCursor}`,
        posted_at: new Date().toISOString(),
        source_metadata: { ingestedVia: 'cron_poller', adapter: this.platform },
      },
    ];
  }
}

export class JobIngestionService {
  private adapters: PlatformAdapter[] = [
    new CuratedPlatformAdapter('LinkedIn'),
    new CuratedPlatformAdapter('Internshala'),
    new CuratedPlatformAdapter('Unstop'),
    new CuratedPlatformAdapter('Indeed'),
    new CuratedPlatformAdapter('Glassdoor'),
  ];

  async upsertJobs(inputs: IngestJobInput[]): Promise<{ inserted: JobListing[]; skippedCount: number }> {
    const inserted: JobListing[] = [];
    let skippedCount = 0;

    for (const item of inputs) {
      const companyNorm = normalizeCompany(item.company);
      const roleNorm = normalizeRole(item.role_title);
      const domain = item.company_domain || `${companyNorm}.com`;
      const postedAt = item.posted_at || new Date().toISOString();

      const { rows } = await db.query<JobListing>(
        `INSERT INTO public.job_listings (
          platform, platform_job_id, company, company_normalized, company_domain, company_logo_color,
          role_title, role_normalized, opportunity_type, work_mode, location,
          stipend_or_ctc_label, compensation_monthly_equiv, compensation_annual_equiv,
          min_cgpa, no_active_backlogs_required, eligible_batches,
          required_skills, preferred_skills, description, apply_url, source_metadata, posted_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11,
          $12, $13, $14,
          $15, $16, $17::jsonb,
          $18::jsonb, $19::jsonb, $20, $21, $22::jsonb, $23
        )
        ON CONFLICT (platform, platform_job_id) DO NOTHING
        RETURNING *`,
        [
          item.platform,
          item.platform_job_id,
          item.company,
          companyNorm,
          domain,
          item.company_logo_color || '#6366f1',
          item.role_title,
          roleNorm,
          item.opportunity_type,
          item.work_mode,
          item.location,
          item.stipend_or_ctc_label,
          item.compensation_monthly_equiv,
          item.compensation_annual_equiv,
          item.min_cgpa,
          item.no_active_backlogs_required,
          JSON.stringify(item.eligible_batches || []),
          JSON.stringify(item.required_skills || []),
          JSON.stringify(item.preferred_skills || []),
          item.description,
          item.apply_url,
          JSON.stringify(item.source_metadata || {}),
          postedAt,
        ]
      );

      if (rows[0]) {
        inserted.push(rows[0]);
      } else {
        skippedCount += 1;
      }
    }

    return { inserted, skippedCount };
  }

  async ensureInitialListings(): Promise<void> {
    const { rows } = await db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM public.job_listings');
    const existingCount = parseInt(rows[0]?.count || '0', 10);
    if (existingCount > 0) return;

    const mapped: IngestJobInput[] = INITIAL_SEED_JOBS.map((j) => ({
      ...j,
      posted_at: minsAgoIso(j.minsAgo),
      source_metadata: { seeded: true },
    }));
    await this.upsertJobs(mapped);
  }

  async pollAllPlatforms(limitPlatforms = 2): Promise<{ inserted: JobListing[]; skippedCount: number }> {
    const startIdx = streamCursor % this.adapters.length;
    const selected: PlatformAdapter[] = [];
    for (let i = 0; i < Math.min(limitPlatforms, this.adapters.length); i++) {
      selected.push(this.adapters[(startIdx + i) % this.adapters.length]);
    }
    streamCursor += 1;

    const batch: IngestJobInput[] = [];
    for (const adapter of selected) {
      const items = await adapter.fetchLatestListings();
      batch.push(...items);
    }
    return this.upsertJobs(batch);
  }
}

export const jobIngestionService = new JobIngestionService();
