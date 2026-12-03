import math
from typing import Any

from app.core.llm_provider import compute_embedding, cosine_similarity, tokenize
from app.models.entities import CandidatePersona, CompanyIntel, JobListing

HIGH_PAY_PROBLEM_KEYWORDS = [
    "staff", "principal", "senior", "architect", "lead", "distributed", "agentic", "rag",
    "llm", "scale", "multi-region", "platform", "infrastructure", "founded", "ai engineer",
    "high impact", "ownership", "equity", "stock", "rsus", "palantir", "microservices",
]


def _bm25_like_overlap(persona_tokens: list[str], jd_tokens: list[str]) -> float:
    if not persona_tokens or not jd_tokens:
        return 0.0
    p_set = set(persona_tokens)
    jd_counts: dict[str, int] = {}
    for tok in jd_tokens:
        jd_counts[tok] = jd_counts.get(tok, 0) + 1
    k1 = 1.5
    score = 0.0
    for tok in p_set:
        tf = jd_counts.get(tok, 0)
        if tf > 0:
            score += (tf * (k1 + 1.0)) / (tf + k1)
    # Normalize softly by persona vocabulary size
    return min(1.0, score / max(8.0, len(p_set) * 0.28))


def _compute_money_and_reward_score(job: JobListing, persona: CandidatePersona, intel: CompanyIntel | None) -> tuple[float, bool, list[dict[str, Any]]]:
    """Score compensation & complex-problem reward signals with full explainability."""
    reasons: list[dict[str, Any]] = []
    score = 52.0  # baseline if salary undisclosed
    high_reward = False

    sal_val = job.salary_max or job.salary_min
    if sal_val:
        if job.salary_currency == "USD":
            ratio = sal_val / max(1, persona.min_salary_usd)
            score = min(100.0, max(25.0, 62.0 + (ratio - 1.0) * 45.0))
            if ratio >= 1.15:
                high_reward = True
                reasons.append({
                    "pillar": "Money & Reward",
                    "impact": "+High",
                    "detail": f"Listed compensation ({job.salary_text or f'${int(sal_val):,}'}) exceeds your ${persona.min_salary_usd:,} floor.",
                })
            elif ratio < 0.85:
                reasons.append({
                    "pillar": "Money & Reward",
                    "impact": "-Low",
                    "detail": f"Listed compensation ({job.salary_text}) is below your ${persona.min_salary_usd:,} target.",
                })
        elif job.salary_currency == "INR_LPA":
            ratio = sal_val / max(1.0, persona.min_salary_inr_lpa)
            score = min(100.0, max(25.0, 62.0 + (ratio - 1.0) * 45.0))
            if ratio >= 1.1:
                high_reward = True
                reasons.append({
                    "pillar": "Money & Reward",
                    "impact": "+High",
                    "detail": f"Listed India package ({job.salary_text}) meets/exceeds your {persona.min_salary_inr_lpa} LPA target.",
                })
    else:
        reasons.append({
            "pillar": "Money & Reward",
            "impact": "Neutral",
            "detail": "Salary not explicitly listed; estimated from problem complexity & company comp reputation.",
        })

    blob = f"{job.title} {job.description}".lower()
    complexity_hits = [kw for kw in HIGH_PAY_PROBLEM_KEYWORDS if kw in blob]
    if len(complexity_hits) >= 4:
        score = min(100.0, score + 18.0)
        high_reward = True
        reasons.append({
            "pillar": "Problem & Skill Depth",
            "impact": "+High",
            "detail": f"High-leverage engineering signals ({', '.join(complexity_hits[:5])}) usually correlate with strong pay & growth.",
        })

    if intel and intel.comp_reputation_score >= 4.0:
        score = min(100.0, score + 10.0)
        reasons.append({
            "pillar": "Comp Reputation",
            "impact": "+Good",
            "detail": f"Public comp reputation scored {intel.comp_reputation_score}/5 across gathered sources.",
        })

    return round(score, 1), high_reward, reasons


def score_job_against_persona(job: JobListing, persona: CandidatePersona, intel: CompanyIntel | None = None) -> JobListing:
    """Compute hybrid Skill + Money/Reward + WLB + Preference scores and human-readable reasons."""
    persona_skills = {s.lower(): s for s in (persona.skills or [])}
    req_skills = job.required_skills or extract_skills_fallback(job)
    matched = [s for s in req_skills if s.lower() in persona_skills]
    missing = [s for s in req_skills if s.lower() not in persona_skills]

    # Hybrid Retrieval Score: BM25 lexical + Cosine embedding similarity + exact skill coverage
    persona_text = f"{persona.headline} {' '.join(persona.skills or [])} {persona.summary} {' '.join(persona.impact_metrics or [])}"
    jd_text = f"{job.title} {job.description}"
    bm25 = _bm25_like_overlap(tokenize(persona_text), tokenize(jd_text))
    p_vec = persona.embedding if persona.embedding else compute_embedding(persona_text)
    j_vec = compute_embedding(jd_text)
    semantic = cosine_similarity(p_vec, j_vec)
    skill_cov = (len(matched) / len(req_skills)) if req_skills else 0.55

    skill_score = round(min(100.0, (0.45 * skill_cov + 0.30 * bm25 + 0.25 * semantic) * 100.0), 1)
    if skill_score < 20 and matched:
        skill_score = max(skill_score, min(85.0, 40.0 + len(matched) * 8.0))

    money_score, is_high_reward, reasons = _compute_money_and_reward_score(job, persona, intel)

    # WLB & Culture Score backed by CompanyIntel
    if intel:
        wlb_score = round((intel.wlb_score * 0.6 + intel.culture_score * 0.4) * 20.0, 1)
        source_names = ", ".join(dict.fromkeys(e.get("source", "Web") for e in (intel.evidence_sources or []))) or "Baseline"
        reasons.append({
            "pillar": "WLB & Culture",
            "impact": "+Good" if intel.wlb_score >= 3.7 else ("-Watchout" if intel.wlb_score < 3.0 else "Neutral"),
            "detail": f"WLB {intel.wlb_score}/5, Culture {intel.culture_score}/5 (Sources: {source_names}).",
        })
    else:
        wlb_score = 70.0
        reasons.append({
            "pillar": "WLB & Culture",
            "impact": "Neutral",
            "detail": "WLB intel not fetched yet — click 'Refresh Intel' for Glassdoor/Google/AmbitionBox evidence.",
        })

    # Preference fit (Remote > Hybrid > Onsite + Deal-breakers)
    mode_priority = [m.lower() for m in (persona.work_mode_priority or ["remote", "hybrid", "onsite"])]
    work_mode = (job.work_mode or "unknown").lower()
    if work_mode == "remote":
        pref_score = 98.0
        reasons.append({"pillar": "Work Mode", "impact": "+Top Match", "detail": "Remote role matches your top priority."})
    elif work_mode == "hybrid":
        pref_score = 74.0 if "hybrid" in mode_priority else 55.0
        reasons.append({"pillar": "Work Mode", "impact": "Neutral", "detail": f"Hybrid role ({job.location}). Verify onsite days & flexibility."})
    elif work_mode == "onsite":
        pref_score = 62.0 if persona.relocation_open else 30.0
        reasons.append({"pillar": "Work Mode", "impact": "Conditional", "detail": f"Onsite role ({job.location}) — worthwhile if comp & WLB evidence are strong."})
    else:
        pref_score = 68.0

    # Deal-breaker check
    jd_lower = jd_text.lower()
    triggered_breakers = [db_term for db_term in (persona.deal_breakers or []) if db_term.lower() in jd_lower]
    if triggered_breakers:
        pref_score = max(10.0, pref_score - 40.0)
        wlb_score = max(15.0, wlb_score - 25.0)
        reasons.append({
            "pillar": "Deal-Breaker Alert",
            "impact": "-Flagged",
            "detail": f"Contains flagged terms: {', '.join(triggered_breakers)}.",
        })

    if matched:
        reasons.append({
            "pillar": "Skill Alignment",
            "impact": "+Match",
            "detail": f"Matched {len(matched)} skills ({', '.join(matched[:6])})" + (f"; Gaps: {', '.join(missing[:3])}" if missing else "."),
        })

    # Weighted blend emphasizing user's Money/Problem bias + Skill + WLB + Preference
    w_money = max(0.05, persona.money_problem_bias)
    w_skill = max(0.05, persona.skill_weight)
    w_wlb = max(0.05, persona.wlb_weight)
    w_pref = 0.20
    w_total = w_money + w_skill + w_wlb + w_pref

    overall = (
        money_score * w_money
        + skill_score * w_skill
        + wlb_score * w_wlb
        + pref_score * w_pref
    ) / w_total

    job.matched_skills = matched
    job.missing_skills = missing
    job.money_score = money_score
    job.skill_score = skill_score
    job.wlb_score = wlb_score
    job.preference_score = round(pref_score, 1)
    job.overall_score = round(math.fsum([overall]), 1)
    job.ranking_reasons = reasons
    job.is_high_reward = is_high_reward
    return job


def extract_skills_fallback(job: JobListing) -> list[str]:
    from app.services.resume_parser import extract_skills

    return extract_skills(f"{job.title} {job.description}")
