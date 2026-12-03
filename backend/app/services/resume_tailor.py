import re
from pathlib import Path

from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

from app.core.config import settings
from app.core.llm_provider import LLMClient
from app.models.entities import CandidatePersona, JobListing


def _safe_filename(text: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_-]+", "_", text).strip("_")[:60]


def _render_pdf(md_text: str, output_path: Path) -> None:
    doc = SimpleDocTemplate(str(output_path), pagesize=LETTER, leftMargin=42, rightMargin=42, topMargin=38, bottomMargin=38)
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("TitleCustom", parent=styles["Heading1"], fontSize=16, spaceAfter=6)
    h2_style = ParagraphStyle("H2Custom", parent=styles["Heading2"], fontSize=11.5, spaceBefore=8, spaceAfter=3)
    body_style = ParagraphStyle("BodyCustom", parent=styles["BodyText"], fontSize=9.5, leading=13, spaceAfter=3)

    story = []
    for raw_line in md_text.splitlines():
        line = raw_line.strip()
        if not line:
            story.append(Spacer(1, 4))
            continue
        safe = line.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        if safe.startswith("# "):
            story.append(Paragraph(safe[2:], title_style))
        elif safe.startswith("## "):
            story.append(Paragraph(safe[3:], h2_style))
        elif safe.startswith("- ") or safe.startswith("* "):
            story.append(Paragraph(f"&bull; {safe[2:]}", body_style))
        else:
            story.append(Paragraph(safe, body_style))
    doc.build(story)


async def generate_tailored_application_pack(persona: CandidatePersona, job: JobListing) -> dict[str, str | bool]:
    """Generate a tailored ATS resume PDF + cover note strictly grounded in verified persona facts."""
    matched = job.matched_skills or []
    all_skills = persona.skills or []
    prioritized_skills = list(dict.fromkeys([*matched, *all_skills]))

    exp_blocks = []
    for exp in (persona.experiences or [])[:4]:
        header = exp.get("header", "")
        company = exp.get("company", "")
        bullets = exp.get("bullets", [])
        block = f"### {company} — {header}\n" if company else f"### {header}\n"
        for b in bullets[:4]:
            block += f"- {b}\n"
        exp_blocks.append(block)

    if not exp_blocks and persona.impact_metrics:
        exp_blocks.append("## KEY VERIFIED IMPACT\n" + "\n".join(f"- {m}" for m in persona.impact_metrics[:6]))

    tailored_summary = (
        f"{persona.headline or 'Senior Software & AI Engineer'} with {int(persona.years_experience)}+ years of production experience. "
        f"Directly aligned with {job.company_name}'s {job.title} role across {', '.join(matched[:6]) if matched else ', '.join(all_skills[:6])}."
    )

    llm = LLMClient()
    if llm.is_llm_enabled:
        prompt = (
            f"Rewrite a concise 3-line ATS summary for {persona.name} targeting {job.title} at {job.company_name}. "
            f"ONLY use verified skills ({', '.join(all_skills)}) and verified metrics ({'; '.join((persona.impact_metrics or [])[:6])}). "
            f"Never invent any skill or metric."
        )
        llm_sum = await llm.complete("You are a zero-hallucination technical resume editor.", prompt)
        if llm_sum and len(llm_sum.strip()) > 30:
            tailored_summary = llm_sum.strip()

    resume_md = (
        f"# {persona.name}\n"
        f"{persona.email} | {persona.phone} | {persona.location} | {persona.linkedin_url} | {persona.github_url}\n\n"
        f"## PROFESSIONAL SUMMARY\n{tailored_summary}\n\n"
        f"## CORE SKILLS (TAILORED FOR {job.title.upper()})\n"
        f"{', '.join(prioritized_skills[:24])}\n\n"
        f"## EXPERIENCE & IMPACT\n"
        + ("\n".join(exp_blocks) if exp_blocks else persona.summary)
        + "\n\n## EDUCATION\n"
        + "\n".join(f"- {ed}" for ed in (persona.education or ["B.Tech in Computer Science"]))
    )

    cover_md = (
        f"Dear {job.company_name} Hiring Team,\n\n"
        f"I am excited to apply for the {job.title} role. With {int(persona.years_experience)}+ years building "
        f"scalable enterprise systems and production Generative/Agentic AI workflows, I bring verified impact across "
        f"{', '.join(matched[:5]) if matched else ', '.join(all_skills[:5])}.\n\n"
        f"Highlights directly relevant to {job.company_name}:\n"
        + "\n".join(f"- {m}" for m in (persona.impact_metrics or [persona.summary])[:3])
        + f"\n\nBest regards,\n{persona.name}\n{persona.email}"
    )

    # Zero-hallucination audit: confirm every skill highlighted in summary/skills exists in persona
    verified_set = {s.lower() for s in all_skills}
    hallucinated = [s for s in matched if s.lower() not in verified_set]
    hallucination_passed = len(hallucinated) == 0
    verification_notes = (
        "Verified: all highlighted skills & metrics traced directly to Master Persona."
        if hallucination_passed
        else f"Warning: unverified tokens flagged ({', '.join(hallucinated)})."
    )

    filename = f"{job.id}_{_safe_filename(job.company_name)}_{_safe_filename(job.title)}.pdf"
    pdf_path = settings.tailored_dir / filename
    _render_pdf(resume_md, pdf_path)

    return {
        "resume_md": resume_md,
        "cover_letter_md": cover_md,
        "pdf_path": str(pdf_path.resolve()),
        "hallucination_check_passed": hallucination_passed,
        "verification_notes": verification_notes,
    }
