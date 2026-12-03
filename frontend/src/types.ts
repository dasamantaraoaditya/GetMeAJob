export interface Persona {
  id: number;
  name: string;
  email: string;
  phone: string;
  location: string;
  headline: string;
  summary: string;
  linkedin_url: string;
  github_url: string;
  portfolio_url: string;
  years_experience: number;
  skills: string[];
  domains: string[];
  experiences: Array<{ header: string; company: string; bullets: string[] }>;
  impact_metrics: string[];
  education: string[];
  target_roles: string[];
  preferred_locations: string[];
  work_mode_priority: string[];
  min_salary_usd: number;
  min_salary_inr_lpa: number;
  money_problem_bias: number;
  skill_weight: number;
  wlb_weight: number;
  notice_period_days: number;
  work_authorization: string;
  relocation_open: boolean;
  deal_breakers: string[];
  custom_requirements: string;
  updated_at: string;
}

export interface EvidenceSource {
  source: string;
  title: string;
  url: string;
  snippet: string;
  sentiment: "positive" | "negative" | "neutral";
  extracted_rating?: number | null;
}

export interface CompanyIntel {
  id: number;
  company_name: string;
  glassdoor_rating: number | null;
  ambitionbox_rating: number | null;
  wlb_score: number;
  culture_score: number;
  comp_reputation_score: number;
  pros: string[];
  cons: string[];
  evidence_sources: EvidenceSource[];
  summary: string;
  updated_at: string;
}

export interface RankingReason {
  pillar: string;
  impact: string;
  detail: string;
}

export interface JobListing {
  id: number;
  source: string;
  external_url: string;
  apply_url: string;
  company_name: string;
  title: string;
  location: string;
  work_mode: string;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string;
  salary_text: string;
  description: string;
  required_skills: string[];
  matched_skills: string[];
  missing_skills: string[];
  overall_score: number;
  money_score: number;
  skill_score: number;
  wlb_score: number;
  preference_score: number;
  ranking_reasons: RankingReason[];
  is_high_reward: boolean;
  is_suppressed: boolean;
  suppression_reason: string | null;
  company_intel: CompanyIntel | null;
  discovered_at: string;
}

export interface PendingField {
  field_id: string;
  label: string;
  field_type: string;
  required: boolean;
  options: string[];
}

export interface ApplyRun {
  id: number;
  application_id: number;
  status: string;
  current_page: number;
  ats_type: string;
  failure_reason: string;
  pending_fields: PendingField[];
  screenshot_path: string | null;
  steps_log: Array<{ timestamp: string; step: string; status: string; detail: string }>;
  confirmation_text: string;
  created_at: string;
  updated_at: string;
}

export type KanbanStage =
  | "needs_input"
  | "auto_applying"
  | "applied"
  | "shortlisted_call"
  | "interview"
  | "hr_negotiation"
  | "got_the_job"
  | "rejected"
  | "archived";

export interface Application {
  id: number;
  job_id: number;
  stage: KanbanStage;
  tailored_resume_path: string;
  tailored_resume_md: string;
  cover_letter_md: string;
  hallucination_check_passed: boolean;
  verification_notes: string;
  notes: string;
  hr_contact: string;
  offered_comp: string;
  interview_date: string;
  applied_at: string | null;
  updated_at: string;
  job: JobListing;
  runs: ApplyRun[];
}

export interface QAMemoryEntry {
  id: number;
  question_pattern: string;
  normalized_key: string;
  answer: string;
  field_type: string;
  source: string;
  times_reused: number;
  failure_context: string;
  created_at: string;
}
