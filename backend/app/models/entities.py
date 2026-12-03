from datetime import UTC, datetime

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(UTC)


class CandidatePersona(Base):
    __tablename__ = "candidate_personas"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(200), default="Candidate")
    email: Mapped[str] = mapped_column(String(200), default="")
    phone: Mapped[str] = mapped_column(String(60), default="")
    location: Mapped[str] = mapped_column(String(200), default="")
    headline: Mapped[str] = mapped_column(String(300), default="")
    summary: Mapped[str] = mapped_column(Text, default="")
    linkedin_url: Mapped[str] = mapped_column(String(300), default="")
    github_url: Mapped[str] = mapped_column(String(300), default="")
    portfolio_url: Mapped[str] = mapped_column(String(300), default="")

    years_experience: Mapped[float] = mapped_column(Float, default=0.0)
    skills: Mapped[list] = mapped_column(JSON, default=list)
    domains: Mapped[list] = mapped_column(JSON, default=list)
    experiences: Mapped[list] = mapped_column(JSON, default=list)
    impact_metrics: Mapped[list] = mapped_column(JSON, default=list)
    education: Mapped[list] = mapped_column(JSON, default=list)
    raw_resume_text: Mapped[str] = mapped_column(Text, default="")
    embedding: Mapped[list] = mapped_column(JSON, default=list)

    # Additional user-supplied preferences not present on resumes
    target_roles: Mapped[list] = mapped_column(JSON, default=list)
    preferred_locations: Mapped[list] = mapped_column(JSON, default=list)
    work_mode_priority: Mapped[list] = mapped_column(JSON, default=lambda: ["remote", "hybrid", "onsite"])
    min_salary_usd: Mapped[int] = mapped_column(Integer, default=120000)
    min_salary_inr_lpa: Mapped[float] = mapped_column(Float, default=40.0)

    # Ranking weights (sum normalized dynamically in RankingEngine)
    money_problem_bias: Mapped[float] = mapped_column(Float, default=0.40)
    skill_weight: Mapped[float] = mapped_column(Float, default=0.35)
    wlb_weight: Mapped[float] = mapped_column(Float, default=0.25)

    notice_period_days: Mapped[int] = mapped_column(Integer, default=30)
    work_authorization: Mapped[str] = mapped_column(String(200), default="India Citizen (Needs Visa Sponsorship for US/EU Onsite)")
    relocation_open: Mapped[bool] = mapped_column(Boolean, default=True)
    deal_breakers: Mapped[list] = mapped_column(JSON, default=lambda: ["unpaid overtime", "996", "commission only"])
    custom_requirements: Mapped[str] = mapped_column(Text, default="")

    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class CompanyIntel(Base):
    __tablename__ = "company_intel"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    company_name: Mapped[str] = mapped_column(String(200))
    normalized_name: Mapped[str] = mapped_column(String(200), unique=True, index=True)
    glassdoor_rating: Mapped[float | None] = mapped_column(Float, nullable=True)
    ambitionbox_rating: Mapped[float | None] = mapped_column(Float, nullable=True)
    wlb_score: Mapped[float] = mapped_column(Float, default=3.5)
    culture_score: Mapped[float] = mapped_column(Float, default=3.5)
    comp_reputation_score: Mapped[float] = mapped_column(Float, default=3.5)
    pros: Mapped[list] = mapped_column(JSON, default=list)
    cons: Mapped[list] = mapped_column(JSON, default=list)
    evidence_sources: Mapped[list] = mapped_column(JSON, default=list)
    summary: Mapped[str] = mapped_column(Text, default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    jobs: Mapped[list["JobListing"]] = relationship("JobListing", back_populates="company_intel")


class JobListing(Base):
    __tablename__ = "job_listings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    fingerprint: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    source: Mapped[str] = mapped_column(String(60), default="jobspy")
    external_url: Mapped[str] = mapped_column(String(1000), default="")
    apply_url: Mapped[str] = mapped_column(String(1000), default="")
    company_name: Mapped[str] = mapped_column(String(200), index=True)
    title: Mapped[str] = mapped_column(String(300))
    location: Mapped[str] = mapped_column(String(200), default="")
    work_mode: Mapped[str] = mapped_column(String(40), default="unknown")

    salary_min: Mapped[float | None] = mapped_column(Float, nullable=True)
    salary_max: Mapped[float | None] = mapped_column(Float, nullable=True)
    salary_currency: Mapped[str] = mapped_column(String(16), default="USD")
    salary_text: Mapped[str] = mapped_column(String(200), default="")
    description: Mapped[str] = mapped_column(Text, default="")

    required_skills: Mapped[list] = mapped_column(JSON, default=list)
    matched_skills: Mapped[list] = mapped_column(JSON, default=list)
    missing_skills: Mapped[list] = mapped_column(JSON, default=list)

    overall_score: Mapped[float] = mapped_column(Float, default=0.0, index=True)
    money_score: Mapped[float] = mapped_column(Float, default=0.0)
    skill_score: Mapped[float] = mapped_column(Float, default=0.0)
    wlb_score: Mapped[float] = mapped_column(Float, default=0.0)
    preference_score: Mapped[float] = mapped_column(Float, default=0.0)
    ranking_reasons: Mapped[list] = mapped_column(JSON, default=list)
    is_high_reward: Mapped[bool] = mapped_column(Boolean, default=False)

    is_suppressed: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    suppression_reason: Mapped[str | None] = mapped_column(String(200), nullable=True)

    company_intel_id: Mapped[int | None] = mapped_column(ForeignKey("company_intel.id"), nullable=True)
    company_intel: Mapped[CompanyIntel | None] = relationship("CompanyIntel", back_populates="jobs")
    application: Mapped["Application | None"] = relationship("Application", back_populates="job", uselist=False)

    discovered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Application(Base):
    __tablename__ = "applications"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("job_listings.id"), unique=True)
    stage: Mapped[str] = mapped_column(String(40), default="auto_applying", index=True)
    # Stages: auto_applying, needs_input, applied, shortlisted_call, interview, hr_negotiation, got_the_job, rejected, archived

    tailored_resume_path: Mapped[str] = mapped_column(String(500), default="")
    tailored_resume_md: Mapped[str] = mapped_column(Text, default="")
    cover_letter_md: Mapped[str] = mapped_column(Text, default="")
    hallucination_check_passed: Mapped[bool] = mapped_column(Boolean, default=True)
    verification_notes: Mapped[str] = mapped_column(Text, default="")

    notes: Mapped[str] = mapped_column(Text, default="")
    hr_contact: Mapped[str] = mapped_column(String(200), default="")
    offered_comp: Mapped[str] = mapped_column(String(120), default="")
    interview_date: Mapped[str] = mapped_column(String(120), default="")
    applied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    job: Mapped[JobListing] = relationship("JobListing", back_populates="application")
    runs: Mapped[list["ApplyRun"]] = relationship("ApplyRun", back_populates="application", order_by="ApplyRun.id.desc()")


class ApplyRun(Base):
    __tablename__ = "apply_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("applications.id"), index=True)
    status: Mapped[str] = mapped_column(String(40), default="running")  # running | needs_input | submitted | failed
    current_page: Mapped[int] = mapped_column(Integer, default=1)
    ats_type: Mapped[str] = mapped_column(String(40), default="generic")
    failure_reason: Mapped[str] = mapped_column(Text, default="")
    pending_fields: Mapped[list] = mapped_column(JSON, default=list)
    screenshot_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    steps_log: Mapped[list] = mapped_column(JSON, default=list)
    confirmation_text: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    application: Mapped[Application] = relationship("Application", back_populates="runs")


class QAMemory(Base):
    __tablename__ = "qa_memory"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    question_pattern: Mapped[str] = mapped_column(Text)
    normalized_key: Mapped[str] = mapped_column(String(200), index=True)
    answer: Mapped[str] = mapped_column(Text)
    field_type: Mapped[str] = mapped_column(String(40), default="text")
    source: Mapped[str] = mapped_column(String(40), default="user_learned")  # resume_seed | user_learned | failure_recovery
    times_reused: Mapped[int] = mapped_column(Integer, default=0)
    embedding: Mapped[list] = mapped_column(JSON, default=list)
    failure_context: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)
