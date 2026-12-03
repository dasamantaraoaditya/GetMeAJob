import re

from sqlalchemy.orm import Session

from app.core.llm_provider import compute_embedding, cosine_similarity
from app.models.entities import CandidatePersona, QAMemory


def normalize_question_key(label: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "_", (label or "").lower()).strip("_")
    return cleaned[:180] or "unknown_field"


def seed_qa_memory_from_persona(db: Session, persona: CandidatePersona) -> None:
    """Ensure baseline factual persona & preference fields exist in QA memory."""
    first_name = (persona.name.split()[0] if persona.name else "Candidate")
    last_name = (" ".join(persona.name.split()[1:]) if persona.name and len(persona.name.split()) > 1 else "")

    seeds = [
        ("Full Name", persona.name, "text"),
        ("First Name", first_name, "text"),
        ("Last Name", last_name or first_name, "text"),
        ("Email Address", persona.email, "email"),
        ("Phone Number / Mobile", persona.phone, "tel"),
        ("Current Location / City", persona.location, "text"),
        ("LinkedIn Profile URL", persona.linkedin_url, "url"),
        ("GitHub Profile URL", persona.github_url, "url"),
        ("Portfolio / Website / Blog URL", persona.portfolio_url, "url"),
        ("Total Years of Experience", str(int(persona.years_experience)), "number"),
        ("Notice Period in Days / How soon can you join", f"{persona.notice_period_days} days", "text"),
        ("Work Authorization / Visa Sponsorship", persona.work_authorization, "text"),
        ("Are you open to relocation / willing to relocate", "Yes" if persona.relocation_open else "Prefer Remote", "text"),
        ("Expected Salary USD / Annual Compensation", f"${persona.min_salary_usd:,}", "text"),
        ("Expected CTC / Salary INR LPA", f"{persona.min_salary_inr_lpa} LPA", "text"),
    ]

    existing_keys = {row.normalized_key for row in db.query(QAMemory).all()}
    added = False
    for question, answer, ftype in seeds:
        if not answer or not str(answer).strip():
            continue
        key = normalize_question_key(question)
        if key in existing_keys:
            continue
        db.add(
            QAMemory(
                question_pattern=question,
                normalized_key=key,
                answer=str(answer).strip(),
                field_type=ftype,
                source="resume_seed",
                embedding=compute_embedding(question),
            )
        )
        added = True
    if added:
        db.commit()


def lookup_qa_answer(db: Session, field_label: str, field_name: str = "") -> tuple[str | None, QAMemory | None, float]:
    """Retrieve best matching answer via exact key or semantic RAG cosine similarity."""
    combined_query = f"{field_label} {field_name}".strip()
    norm_label = normalize_question_key(field_label)
    norm_name = normalize_question_key(field_name)

    entries = db.query(QAMemory).all()
    if not entries:
        return None, None, 0.0

    # 1. Exact or strong substring key match
    for entry in entries:
        if entry.normalized_key == norm_label or (norm_name and entry.normalized_key == norm_name):
            return entry.answer, entry, 1.0

    # Common deterministic field aliases before vector similarity
    alias_rules: list[tuple[list[str], str]] = [
        (["first_name", "fname", "given_name"], "first_name"),
        (["last_name", "lname", "surname", "family_name"], "last_name"),
        (["full_name", "your_name", "candidate_name"], "full_name"),
        (["email", "e_mail"], "email_address"),
        (["phone", "mobile", "telephone", "contact_number"], "phone_number_mobile"),
        (["linkedin"], "linkedin_profile_url"),
        (["github"], "github_profile_url"),
        (["portfolio", "website", "blog"], "portfolio_website_blog_url"),
        (["notice_period", "how_soon", "start_date", "join"], "notice_period_in_days_how_soon_can_you_join"),
        (["sponsorship", "visa", "work_authorization", "authorized_to_work"], "work_authorization_visa_sponsorship"),
        (["relocat"], "are_you_open_to_relocation_willing_to_relocate"),
        (["years_of_experience", "yoe", "total_experience"], "total_years_of_experience"),
    ]
    key_map = {e.normalized_key: e for e in entries}
    haystack = f"{norm_label}_{norm_name}"
    for needles, target_key in alias_rules:
        if any(n in haystack for n in needles) and target_key in key_map:
            hit = key_map[target_key]
            return hit.answer, hit, 0.94

    # 2. Semantic RAG similarity over learned question embeddings
    q_vec = compute_embedding(combined_query)
    best_entry: QAMemory | None = None
    best_sim = 0.0
    for entry in entries:
        vec = entry.embedding or compute_embedding(entry.question_pattern)
        sim = cosine_similarity(q_vec, vec)
        if sim > best_sim:
            best_sim = sim
            best_entry = entry

    if best_entry and best_sim >= 0.62:
        return best_entry.answer, best_entry, round(best_sim, 3)

    return None, None, round(best_sim, 3)


def learn_qa_entry(
    db: Session,
    question_pattern: str,
    answer: str,
    field_type: str = "text",
    source: str = "failure_recovery",
    failure_context: str = "",
) -> QAMemory:
    """Persist or update learned Q&A memory so future apply runs never fail on the same question."""
    key = normalize_question_key(question_pattern)
    existing = db.query(QAMemory).filter(QAMemory.normalized_key == key).first()
    if existing:
        existing.answer = answer.strip()
        existing.source = source
        existing.failure_context = failure_context or existing.failure_context
        existing.embedding = compute_embedding(question_pattern)
        db.commit()
        db.refresh(existing)
        return existing

    entry = QAMemory(
        question_pattern=question_pattern.strip(),
        normalized_key=key,
        answer=answer.strip(),
        field_type=field_type,
        source=source,
        embedding=compute_embedding(question_pattern),
        failure_context=failure_context,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry
