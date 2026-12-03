import re
from pathlib import Path
from typing import Any

from pypdf import PdfReader

from app.core.llm_provider import LLMClient, compute_embedding

KNOWN_SKILLS = [
    "Java", "Python", "TypeScript", "JavaScript", "SQL", "Go", "Rust", "C++", "HTML", "CSS", "SCSS",
    "Spring Boot", "FastAPI", "Django", "Flask", "Node.js", "Express", "React", "Next.js", "Angular",
    "AngularJS", "Vue.js", "Backbone.js", "Marionette", "Tailwind", "Bootstrap", "Material CSS",
    "Generative AI", "Agentic AI", "RAG", "LangChain", "LangGraph", "CrewAI", "AutoGen", "MCP",
    "OpenAI", "OpenAI APIs", "Ollama", "Palantir", "Camunda", "Selenium", "Playwright", "RPA",
    "AWS", "Azure", "Azure DevOps", "GCP", "Docker", "Kubernetes", "Jenkins", "Ansible", "Terraform",
    "GitLab", "CI/CD", "PostgreSQL", "pgvector", "MySQL", "MongoDB", "Couchbase", "Redis",
    "Elasticsearch", "Qdrant", "Pinecone", "Weaviate", "Milvus", "FAISS", "ChromaDB", "RabbitMQ", "Kafka",
    "Microservices", "REST", "GraphQL", "LDAP", "Active Directory", "OpenLayers", "iOS", "WKWebView",
    "Git", "JIRA", "Linux", "Coverity", "WhiteSource", "Rapid7", "PyTorch", "Hugging Face",
]

DOMAIN_KEYWORDS = {
    "Healthcare & Clinical Trials": ["clinical trial", "healthcare", "fda", "patient", "pharma"],
    "Generative & Agentic AI": ["generative ai", "llm", "agentic ai", "rag", "openai", "langgraph", "palantir"],
    "Enterprise SaaS & Analytics": ["analytics", "enterprise", "admin", "ldap", "active directory", "500+"],
    "Industrial IoT & Asset Tracking": ["asset management", "iot", "openlayers", "hardware", "map"],
    "Cloud & DevOps Automation": ["ci/cd", "jenkins", "ansible", "terraform", "docker", "azure devops", "aws"],
}


def extract_text_from_file(file_path: Path) -> str:
    suffix = file_path.suffix.lower()
    if suffix == ".pdf":
        reader = PdfReader(str(file_path))
        pages = [page.extract_text() or "" for page in reader.pages]
        return "\n".join(pages).strip()
    return file_path.read_text(encoding="utf-8", errors="ignore").strip()


def extract_skills(text: str) -> list[str]:
    lowered = text.lower()
    found: list[str] = []
    for skill in KNOWN_SKILLS:
        # Word-boundary-aware check for short tokens like Go / AI / C++
        pattern = r"(?<![a-z0-9])" + re.escape(skill.lower()) + r"(?![a-z0-9])"
        if re.search(pattern, lowered):
            found.append(skill)
    return list(dict.fromkeys(found))


def extract_impact_metrics(text: str) -> list[str]:
    lines = [ln.strip("•-* \t") for ln in text.splitlines() if ln.strip()]
    metric_re = re.compile(r"(\d+\s*%|\d+\+|\$[\d,]+|multi-million|\d+\s*(?:hours?|minutes?|sites?|clients?|users?))", re.I)
    metrics = []
    for line in lines:
        if metric_re.search(line) and 20 <= len(line) <= 260:
            metrics.append(line)
    return list(dict.fromkeys(metrics))[:15]


def extract_years_experience(text: str) -> float:
    explicit = re.search(r"(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)\s+of\s+experience", text, re.I)
    if explicit:
        return float(explicit.group(1))
    years = [int(y) for y in re.findall(r"\b(201\d|202\d)\b", text)]
    if len(years) >= 2:
        span = max(years) - min(years)
        if 1 <= span <= 25:
            return float(span)
    return 5.0


def extract_experiences(text: str) -> list[dict[str, Any]]:
    """Parse resume lines into structured role blocks or summary highlights."""
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    date_re = re.compile(r"(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|\d{2}/)\s*\d{4}.*(Present|\d{4})", re.I)
    experiences: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None

    for i, line in enumerate(lines):
        if date_re.search(line):
            title_guess = line
            company_guess = lines[i + 1] if i + 1 < len(lines) and not lines[i + 1].startswith("•") else ""
            if current:
                experiences.append(current)
            current = {
                "header": title_guess,
                "company": company_guess,
                "bullets": [],
            }
        elif current and (line.startswith("•") or line.startswith("-") or line.startswith("*")):
            cleaned = line.lstrip("•-* ").strip()
            if len(cleaned) > 15:
                current["bullets"].append(cleaned)

    if current:
        experiences.append(current)
    return experiences[:8]


def _ensure_https(url: str) -> str:
    cleaned = re.sub(r"^https?://", "", url.strip(), flags=re.I)
    return f"https://{cleaned}" if cleaned else ""


async def parse_resume_to_persona(raw_text: str, existing_persona: dict[str, Any] | None = None) -> dict[str, Any]:
    """Extract candidate persona deterministically, optionally enriched by configured LLM."""
    lines = [ln.strip() for ln in raw_text.splitlines() if ln.strip()]
    name = existing_persona.get("name") if existing_persona and existing_persona.get("name") != "Candidate" else ""
    if not name and lines:
        first_candidate = lines[0]
        if len(first_candidate.split()) <= 5 and "@" not in first_candidate and not any(c.isdigit() for c in first_candidate):
            name = first_candidate

    email_m = re.search(r"[\w.+-]+@[\w-]+\.[\w.-]+", raw_text)
    phone_m = re.search(r"(\+?\d[\d\-\s]{8,15}\d)", raw_text)
    linkedin_m = re.search(r"(?:https?://)?(?:www\.)?linkedin\.com/in/[A-Za-z0-9\-_]+", raw_text, re.I)
    github_m = re.search(r"(?:https?://)?(?:www\.)?github\.com/[A-Za-z0-9\-_]+", raw_text, re.I)
    wp_m = re.search(r"(?:https?://)?[A-Za-z0-9\-_]+\.wordpress\.com/?", raw_text, re.I)

    skills = extract_skills(raw_text)
    if existing_persona:
        skills = list(dict.fromkeys([*existing_persona.get("skills", []), *skills]))

    lowered = raw_text.lower()
    domains = [dom for dom, kws in DOMAIN_KEYWORDS.items() if any(kw in lowered for kw in kws)]
    impact_metrics = extract_impact_metrics(raw_text)
    if existing_persona:
        impact_metrics = list(dict.fromkeys([*existing_persona.get("impact_metrics", []), *impact_metrics]))[:20]

    experiences = extract_experiences(raw_text)
    years_exp = max(extract_years_experience(raw_text), float((existing_persona or {}).get("years_experience", 0.0)))

    summary_match = re.search(r"(?:Summary|Profile)\s*\n(.{60,900}?)(?:\n(?:Technical Skills|WORK EXPERIENCE|Experience|SKILLS))", raw_text, re.I | re.S)
    summary = summary_match.group(1).replace("\n", " ").strip() if summary_match else (existing_persona or {}).get("summary", "")

    if not summary and lines:
        summary = " ".join(lines[:6])[:500]

    location = (existing_persona or {}).get("location", "")
    if not location:
        loc_m = re.search(r"(Hyderabad[^\n,|]*|Bengaluru[^\n,|]*|Bangalore[^\n,|]*|Remote)", raw_text, re.I)
        location = loc_m.group(1).strip() if loc_m else "Hyderabad, India"

    headline = (existing_persona or {}).get("headline", "")
    if not headline:
        headline = f"Senior Full-Stack & AI Engineer ({int(years_exp)}+ yrs)" if "Generative AI" in skills or "Agentic AI" in skills else f"Senior Software Engineer ({int(years_exp)}+ yrs)"

    # Optional LLM refinement if user enabled Ollama / OpenAI-compatible provider
    llm = LLMClient()
    if llm.is_llm_enabled and raw_text:
        refined = await llm.complete(
            "Summarize this candidate in 2 concise sentences highlighting seniority, tech stack, and measurable impact. Return plain text only.",
            raw_text[:4000],
        )
        if refined and len(refined.strip()) > 30:
            summary = refined.strip()

    merged_text = ((existing_persona or {}).get("raw_resume_text", "") + "\n\n" + raw_text).strip()
    embedding = compute_embedding(" ".join(skills) + " " + summary + " " + " ".join(impact_metrics))

    return {
        "name": name or "Candidate",
        "email": email_m.group(0) if email_m else (existing_persona or {}).get("email", ""),
        "phone": phone_m.group(1).strip() if phone_m else (existing_persona or {}).get("phone", ""),
        "location": location,
        "headline": headline,
        "summary": summary,
        "linkedin_url": _ensure_https(linkedin_m.group(0)) if linkedin_m else (existing_persona or {}).get("linkedin_url", ""),
        "github_url": _ensure_https(github_m.group(0)) if github_m else (existing_persona or {}).get("github_url", ""),
        "portfolio_url": _ensure_https(wp_m.group(0)) if wp_m else (existing_persona or {}).get("portfolio_url", ""),
        "years_experience": years_exp,
        "skills": skills,
        "domains": domains,
        "experiences": experiences if experiences else (existing_persona or {}).get("experiences", []),
        "impact_metrics": impact_metrics,
        "education": (existing_persona or {}).get("education", ["B.Tech Computer Science"]),
        "raw_resume_text": merged_text[-20000:],
        "embedding": embedding,
    }
