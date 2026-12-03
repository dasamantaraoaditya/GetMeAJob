from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class PersonaPreferencesUpdate(BaseModel):
    name: str | None = None
    email: str | None = None
    phone: str | None = None
    location: str | None = None
    headline: str | None = None
    summary: str | None = None
    linkedin_url: str | None = None
    github_url: str | None = None
    portfolio_url: str | None = None
    years_experience: float | None = None
    skills: list[str] | None = None
    target_roles: list[str] | None = None
    preferred_locations: list[str] | None = None
    work_mode_priority: list[str] | None = None
    min_salary_usd: int | None = None
    min_salary_inr_lpa: float | None = None
    money_problem_bias: float | None = Field(default=None, ge=0.0, le=1.0)
    skill_weight: float | None = Field(default=None, ge=0.0, le=1.0)
    wlb_weight: float | None = Field(default=None, ge=0.0, le=1.0)
    notice_period_days: int | None = None
    work_authorization: str | None = None
    relocation_open: bool | None = None
    deal_breakers: list[str] | None = None
    custom_requirements: str | None = None


class PersonaOut(BaseModel):
    id: int
    name: str
    email: str
    phone: str
    location: str
    headline: str
    summary: str
    linkedin_url: str
    github_url: str
    portfolio_url: str
    years_experience: float
    skills: list[str]
    domains: list[str]
    experiences: list[dict[str, Any]]
    impact_metrics: list[str]
    education: list[str]
    target_roles: list[str]
    preferred_locations: list[str]
    work_mode_priority: list[str]
    min_salary_usd: int
    min_salary_inr_lpa: float
    money_problem_bias: float
    skill_weight: float
    wlb_weight: float
    notice_period_days: int
    work_authorization: str
    relocation_open: bool
    deal_breakers: list[str]
    custom_requirements: str
    updated_at: datetime

    model_config = {"from_attributes": True}


class CompanyIntelOut(BaseModel):
    id: int
    company_name: str
    glassdoor_rating: float | None
    ambitionbox_rating: float | None
    wlb_score: float
    culture_score: float
    comp_reputation_score: float
    pros: list[str]
    cons: list[str]
    evidence_sources: list[dict[str, Any]]
    summary: str
    updated_at: datetime

    model_config = {"from_attributes": True}


class JobOut(BaseModel):
    id: int
    source: str
    external_url: str
    apply_url: str
    company_name: str
    title: str
    location: str
    work_mode: str
    salary_min: float | None
    salary_max: float | None
    salary_currency: str
    salary_text: str
    description: str
    required_skills: list[str]
    matched_skills: list[str]
    missing_skills: list[str]
    overall_score: float
    money_score: float
    skill_score: float
    wlb_score: float
    preference_score: float
    ranking_reasons: list[dict[str, Any]]
    is_high_reward: bool
    is_suppressed: bool
    suppression_reason: str | None
    company_intel: CompanyIntelOut | None = None
    discovered_at: datetime

    model_config = {"from_attributes": True}


class DiscoveryRequest(BaseModel):
    queries: list[str] = Field(default_factory=lambda: ["Senior AI Engineer", "Full Stack AI Engineer"])
    locations: list[str] = Field(default_factory=lambda: ["Remote", "Hyderabad, India"])
    include_jobspy: bool = True
    include_ats_boards: bool = True
    ats_companies: list[dict[str, str]] = Field(default_factory=list)
    results_per_query: int = Field(default=12, ge=1, le=50)
    enrich_wlb_intel: bool = True


class ManualJobCreate(BaseModel):
    company_name: str
    title: str
    location: str = "Remote"
    work_mode: str = "remote"
    apply_url: str
    salary_text: str = ""
    description: str


class ApplyRunOut(BaseModel):
    id: int
    application_id: int
    status: str
    current_page: int
    ats_type: str
    failure_reason: str
    pending_fields: list[dict[str, Any]]
    screenshot_path: str | None
    steps_log: list[dict[str, Any]]
    confirmation_text: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ApplicationOut(BaseModel):
    id: int
    job_id: int
    stage: str
    tailored_resume_path: str
    tailored_resume_md: str
    cover_letter_md: str
    hallucination_check_passed: bool
    verification_notes: str
    notes: str
    hr_contact: str
    offered_comp: str
    interview_date: str
    applied_at: datetime | None
    updated_at: datetime
    job: JobOut
    runs: list[ApplyRunOut] = []

    model_config = {"from_attributes": True}


class ApplicationStageUpdate(BaseModel):
    stage: str
    notes: str | None = None
    hr_contact: str | None = None
    offered_comp: str | None = None
    interview_date: str | None = None


class ResolveApplyInputRequest(BaseModel):
    answers: dict[str, str]
    save_to_memory: bool = True
    manual_submission_completed: bool = False


class QAMemoryOut(BaseModel):
    id: int
    question_pattern: str
    normalized_key: str
    answer: str
    field_type: str
    source: str
    times_reused: int
    failure_context: str
    created_at: datetime

    model_config = {"from_attributes": True}


class QAMemoryCreate(BaseModel):
    question_pattern: str
    answer: str
    field_type: str = "text"
    failure_context: str = ""
