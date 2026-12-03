from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, HTMLResponse
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.core.database import get_db
from app.core.llm_provider import compute_embedding
from app.models.entities import Application, CandidatePersona, JobListing, QAMemory
from app.schemas.api import (
    ApplicationOut,
    ApplicationStageUpdate,
    DiscoveryRequest,
    JobOut,
    ManualJobCreate,
    PersonaOut,
    PersonaPreferencesUpdate,
    QAMemoryCreate,
    QAMemoryOut,
    ResolveApplyInputRequest,
)
from app.services.auto_applier import resolve_and_resume_apply, start_conscious_apply
from app.services.company_intel import gather_company_intel
from app.services.job_discovery import build_job_fingerprint, discover_and_rank_jobs, parse_salary_from_text
from app.services.qa_memory import learn_qa_entry, seed_qa_memory_from_persona
from app.services.ranking_engine import score_job_against_persona
from app.services.resume_parser import extract_skills, extract_text_from_file, parse_resume_to_persona

router = APIRouter(prefix="/api", tags=["getmeajob"])

VALID_STAGES = {
    "auto_applying",
    "needs_input",
    "applied",
    "shortlisted_call",
    "interview",
    "hr_negotiation",
    "got_the_job",
    "rejected",
    "archived",
}


def _get_or_create_persona(db: Session) -> CandidatePersona:
    persona = db.query(CandidatePersona).first()
    if not persona:
        persona = CandidatePersona(
            name="Candidate",
            headline="Senior Software & AI Engineer",
            target_roles=["Senior AI Engineer", "Senior Full Stack AI Engineer"],
            preferred_locations=["Remote", "Hyderabad", "Bengaluru"],
            work_mode_priority=["remote", "hybrid", "onsite"],
        )
        db.add(persona)
        db.commit()
        db.refresh(persona)
    return persona


def _rescore_active_jobs(db: Session, persona: CandidatePersona) -> None:
    jobs = db.query(JobListing).options(joinedload(JobListing.company_intel)).filter(JobListing.is_suppressed.is_(False)).all()
    for job in jobs:
        score_job_against_persona(job, persona, job.company_intel)
    db.commit()


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "llm_provider": settings.llm_provider}


@router.get("/persona", response_model=PersonaOut)
def get_persona(db: Session = Depends(get_db)) -> CandidatePersona:
    return _get_or_create_persona(db)


@router.put("/persona", response_model=PersonaOut)
def update_persona(payload: PersonaPreferencesUpdate, db: Session = Depends(get_db)) -> CandidatePersona:
    persona = _get_or_create_persona(db)
    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(persona, k, v)
    persona.embedding = compute_embedding(f"{persona.headline} {' '.join(persona.skills or [])} {persona.summary}")
    db.commit()
    db.refresh(persona)
    seed_qa_memory_from_persona(db, persona)
    _rescore_active_jobs(db, persona)
    return persona


@router.post("/persona/upload-resume", response_model=PersonaOut)
async def upload_resume(file: UploadFile = File(...), db: Session = Depends(get_db)) -> CandidatePersona:
    persona = _get_or_create_persona(db)
    dest = settings.uploads_dir / Path(file.filename or "resume.pdf").name
    content = await file.read()
    dest.write_bytes(content)

    raw_text = extract_text_from_file(dest)
    if not raw_text:
        raise HTTPException(status_code=400, detail="Could not extract readable text from uploaded file.")

    existing_dict = {
        "name": persona.name,
        "email": persona.email,
        "phone": persona.phone,
        "location": persona.location,
        "headline": persona.headline,
        "summary": persona.summary,
        "linkedin_url": persona.linkedin_url,
        "github_url": persona.github_url,
        "portfolio_url": persona.portfolio_url,
        "years_experience": persona.years_experience,
        "skills": persona.skills or [],
        "impact_metrics": persona.impact_metrics or [],
        "experiences": persona.experiences or [],
        "education": persona.education or [],
        "raw_resume_text": persona.raw_resume_text or "",
    }
    parsed = await parse_resume_to_persona(raw_text, existing_dict)
    for k, v in parsed.items():
        setattr(persona, k, v)
    db.commit()
    db.refresh(persona)
    seed_qa_memory_from_persona(db, persona)
    _rescore_active_jobs(db, persona)
    return persona


@router.post("/jobs/discover")
async def discover_jobs(payload: DiscoveryRequest, db: Session = Depends(get_db)):
    persona = _get_or_create_persona(db)
    return await discover_and_rank_jobs(
        db=db,
        persona=persona,
        queries=payload.queries,
        locations=payload.locations,
        include_jobspy=payload.include_jobspy,
        include_ats_boards=payload.include_ats_boards,
        ats_companies=payload.ats_companies,
        results_per_query=payload.results_per_query,
        enrich_wlb_intel=payload.enrich_wlb_intel,
    )


@router.post("/jobs/manual", response_model=JobOut)
async def add_manual_job(payload: ManualJobCreate, db: Session = Depends(get_db)) -> JobListing:
    persona = _get_or_create_persona(db)
    fp = build_job_fingerprint(payload.company_name, payload.title, payload.location, payload.apply_url)
    existing = db.query(JobListing).options(joinedload(JobListing.company_intel)).filter(JobListing.fingerprint == fp).first()
    if existing:
        existing.is_suppressed = False
        db.commit()
        return existing

    intel = await gather_company_intel(db, payload.company_name)
    sal_min, sal_max, curr, sal_text = parse_salary_from_text(payload.salary_text or payload.description)
    job = JobListing(
        fingerprint=fp,
        source="manual",
        external_url=payload.apply_url,
        apply_url=payload.apply_url,
        company_name=payload.company_name,
        title=payload.title,
        location=payload.location,
        work_mode=payload.work_mode.lower(),
        salary_min=sal_min,
        salary_max=sal_max,
        salary_currency=curr,
        salary_text=payload.salary_text or sal_text,
        description=payload.description,
        required_skills=extract_skills(f"{payload.title} {payload.description}"),
        company_intel_id=intel.id,
    )
    score_job_against_persona(job, persona, intel)
    db.add(job)
    db.commit()
    db.refresh(job)
    return db.query(JobListing).options(joinedload(JobListing.company_intel)).filter(JobListing.id == job.id).first()


@router.get("/jobs/feed", response_model=list[JobOut])
def get_job_feed(
    work_mode: str | None = Query(default=None),
    min_score: float = Query(default=0.0),
    high_reward_only: bool = Query(default=False),
    search: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[JobListing]:
    """Return ONLY fresh, non-applied, non-suppressed jobs ranked by overall_score DESC."""
    applied_ids = [row[0] for row in db.query(Application.job_id).all()]
    query = (
        db.query(JobListing)
        .options(joinedload(JobListing.company_intel))
        .filter(JobListing.is_suppressed.is_(False))
        .filter(JobListing.overall_score >= min_score)
    )
    if applied_ids:
        query = query.filter(~JobListing.id.in_(applied_ids))
    if work_mode and work_mode != "all":
        query = query.filter(JobListing.work_mode == work_mode.lower())
    if high_reward_only:
        query = query.filter(JobListing.is_high_reward.is_(True))
    if search:
        like = f"%{search.strip()}%"
        query = query.filter((JobListing.title.ilike(like)) | (JobListing.company_name.ilike(like)))

    return query.order_by(JobListing.overall_score.desc(), JobListing.discovered_at.desc()).limit(100).all()


@router.post("/jobs/{job_id}/not-interested")
def mark_not_interested(job_id: int, reason: str = "User marked not interested", db: Session = Depends(get_db)):
    job = db.query(JobListing).filter(JobListing.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    job.is_suppressed = True
    job.suppression_reason = reason[:195]
    db.commit()
    return {"status": "suppressed", "job_id": job_id}


@router.post("/jobs/{job_id}/refresh-intel", response_model=JobOut)
async def refresh_job_intel(job_id: int, db: Session = Depends(get_db)) -> JobListing:
    persona = _get_or_create_persona(db)
    job = db.query(JobListing).filter(JobListing.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    intel = await gather_company_intel(db, job.company_name, force_refresh=True)
    job.company_intel_id = intel.id
    score_job_against_persona(job, persona, intel)
    db.commit()
    return db.query(JobListing).options(joinedload(JobListing.company_intel)).filter(JobListing.id == job.id).first()


@router.post("/jobs/{job_id}/apply", response_model=ApplicationOut)
async def apply_to_job(job_id: int, db: Session = Depends(get_db)) -> Application:
    persona = _get_or_create_persona(db)
    job = db.query(JobListing).options(joinedload(JobListing.company_intel)).filter(JobListing.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    await start_conscious_apply(db, persona, job)
    return (
        db.query(Application)
        .options(joinedload(Application.job).joinedload(JobListing.company_intel), joinedload(Application.runs))
        .filter(Application.job_id == job_id)
        .first()
    )


@router.get("/applications", response_model=list[ApplicationOut])
def list_applications(db: Session = Depends(get_db)) -> list[Application]:
    return (
        db.query(Application)
        .options(joinedload(Application.job).joinedload(JobListing.company_intel), joinedload(Application.runs))
        .order_by(Application.updated_at.desc())
        .all()
    )


@router.patch("/applications/{app_id}/stage", response_model=ApplicationOut)
def update_application_stage(app_id: int, payload: ApplicationStageUpdate, db: Session = Depends(get_db)) -> Application:
    if payload.stage not in VALID_STAGES:
        raise HTTPException(status_code=400, detail=f"Invalid stage. Valid stages: {sorted(VALID_STAGES)}")
    app_record = db.query(Application).filter(Application.id == app_id).first()
    if not app_record:
        raise HTTPException(status_code=404, detail="Application not found")
    app_record.stage = payload.stage
    if payload.notes is not None:
        app_record.notes = payload.notes
    if payload.hr_contact is not None:
        app_record.hr_contact = payload.hr_contact
    if payload.offered_comp is not None:
        app_record.offered_comp = payload.offered_comp
    if payload.interview_date is not None:
        app_record.interview_date = payload.interview_date
    db.commit()
    return (
        db.query(Application)
        .options(joinedload(Application.job).joinedload(JobListing.company_intel), joinedload(Application.runs))
        .filter(Application.id == app_id)
        .first()
    )


@router.post("/applications/{app_id}/resolve", response_model=ApplicationOut)
async def resolve_application(app_id: int, payload: ResolveApplyInputRequest, db: Session = Depends(get_db)) -> Application:
    app_record = (
        db.query(Application)
        .options(joinedload(Application.job), joinedload(Application.runs))
        .filter(Application.id == app_id)
        .first()
    )
    if not app_record:
        raise HTTPException(status_code=404, detail="Application not found")
    await resolve_and_resume_apply(
        db=db,
        application=app_record,
        answers=payload.answers,
        save_to_memory=payload.save_to_memory,
        manual_submission_completed=payload.manual_submission_completed,
    )
    return (
        db.query(Application)
        .options(joinedload(Application.job).joinedload(JobListing.company_intel), joinedload(Application.runs))
        .filter(Application.id == app_id)
        .first()
    )


@router.get("/applications/{app_id}/tailored-pdf")
def download_tailored_pdf(app_id: int, db: Session = Depends(get_db)):
    app_record = db.query(Application).filter(Application.id == app_id).first()
    if not app_record or not app_record.tailored_resume_path or not Path(app_record.tailored_resume_path).exists():
        raise HTTPException(status_code=404, detail="Tailored PDF not found")
    return FileResponse(app_record.tailored_resume_path, media_type="application/pdf", filename=Path(app_record.tailored_resume_path).name)


@router.get("/screenshots/{filename}")
def get_screenshot(filename: str):
    path = settings.screenshots_dir / Path(filename).name
    if not path.exists():
        raise HTTPException(status_code=404, detail="Screenshot not found")
    return FileResponse(str(path), media_type="image/png")


@router.get("/memory", response_model=list[QAMemoryOut])
def list_qa_memory(db: Session = Depends(get_db)) -> list[QAMemory]:
    return db.query(QAMemory).order_by(QAMemory.times_reused.desc(), QAMemory.updated_at.desc()).all()


@router.post("/memory", response_model=QAMemoryOut)
def create_qa_memory(payload: QAMemoryCreate, db: Session = Depends(get_db)) -> QAMemory:
    return learn_qa_entry(
        db=db,
        question_pattern=payload.question_pattern,
        answer=payload.answer,
        field_type=payload.field_type,
        source="user_learned",
        failure_context=payload.failure_context,
    )


@router.delete("/memory/{entry_id}")
def delete_qa_memory(entry_id: int, db: Session = Depends(get_db)):
    entry = db.query(QAMemory).filter(QAMemory.id == entry_id).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Memory entry not found")
    db.delete(entry)
    db.commit()
    return {"deleted": entry_id}


# --- Built-in 2-page ATS Portal Simulator for live end-to-end auto-apply testing ---
@router.get("/demo-ats", response_class=HTMLResponse)
def demo_ats_page1() -> str:
    return """<!doctype html>
<html><head><title>Acme AI ATS — Page 1</title></head>
<body style="font-family:sans-serif;max-width:640px;margin:40px auto;">
  <h1>Apply to Acme AI — Senior Applied AI Engineer</h1>
  <form action="/api/demo-ats/step2" method="post">
    <label for="full_name">Full Name *</label><br/>
    <input id="full_name" name="full_name" required /><br/><br/>
    <label for="email">Email Address *</label><br/>
    <input id="email" name="email" type="email" required /><br/><br/>
    <label for="resume">Upload Resume PDF *</label><br/>
    <input id="resume" name="resume" type="file" required /><br/><br/>
    <button type="submit">Continue to Screening Questions</button>
  </form>
</body></html>"""


@router.post("/demo-ats/step2", response_class=HTMLResponse)
def demo_ats_page2() -> str:
    return """<!doctype html>
<html><head><title>Acme AI ATS — Page 2</title></head>
<body style="font-family:sans-serif;max-width:640px;margin:40px auto;">
  <h2>Step 2: Role Screening Questions</h2>
  <form action="/api/demo-ats/submit" method="post">
    <label for="rag_prod">Describe your production RAG or LLM evaluation experience *</label><br/>
    <textarea id="rag_prod" name="rag_prod" required></textarea><br/><br/>
    <label for="notice">Notice Period in Days *</label><br/>
    <input id="notice" name="notice" required /><br/><br/>
    <button type="submit">Submit Application</button>
  </form>
</body></html>"""


@router.post("/demo-ats/submit", response_class=HTMLResponse)
def demo_ats_submit() -> str:
    return """<!doctype html>
<html><head><title>Application Submitted</title></head>
<body style="font-family:sans-serif;max-width:640px;margin:40px auto;">
  <h1>Thank you for applying! Application submitted.</h1>
  <p>We have received your application and tailored resume.</p>
</body></html>"""
