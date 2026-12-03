import asyncio
import re
from typing import Any

from ddgs import DDGS
from sqlalchemy.orm import Session

from app.core.llm_provider import LLMClient
from app.models.entities import CompanyIntel

POSITIVE_WLB_TERMS = [
    "work-life balance", "work life balance", "flexible", "remote friendly", "great culture",
    "supportive", "good benefits", "healthy culture", "no micromanagement", "unlimited pto",
    "good pay", "competitive salary", "high compensation", "rsus", "equity",
]
NEGATIVE_WLB_TERMS = [
    "toxic", "burnout", "long hours", "micromanage", "layoffs", "overworked",
    "poor work-life", "bad work life", "no work life", "weekend work", "996", "underpaid",
]


def normalize_company_name(name: str) -> str:
    cleaned = re.sub(r"\b(inc|llc|ltd|pvt|corp|corporation|technologies|tech|private|limited)\b\.?", "", name.lower())
    cleaned = re.sub(r"[^a-z0-9]+", " ", cleaned).strip()
    return cleaned or name.lower().strip()


def _extract_rating(text: str) -> float | None:
    patterns = [
        r"(\d(?:\.\d)?)\s*/\s*5",
        r"rating\s*(?:of|:)?\s*(\d(?:\.\d)?)\s*out\s*of\s*5",
        r"(\d(?:\.\d)?)\s*stars?",
    ]
    for pat in patterns:
        m = re.search(pat, text, re.I)
        if m:
            val = float(m.group(1))
            if 1.0 <= val <= 5.0:
                return val
    return None


def _search_company_reviews_sync(company_name: str) -> list[dict[str, Any]]:
    """Query public web snippets across Glassdoor, AmbitionBox, LinkedIn, Google/Reddit without bypassing gates."""
    queries = [
        f'"{company_name}" work life balance glassdoor OR ambitionbox review',
        f'"{company_name}" engineering culture salary levels.fyi OR linkedin OR reddit',
    ]
    collected: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    try:
        with DDGS() as ddgs:
            for query in queries:
                try:
                    results = list(ddgs.text(query, max_results=4))
                except Exception:
                    results = []
                for item in results:
                    url = item.get("href") or item.get("link") or ""
                    if not url or url in seen_urls:
                        continue
                    seen_urls.add(url)
                    title = item.get("title", "")
                    snippet = item.get("body", "")
                    combined = f"{title} {snippet}".lower()
                    source_label = "Web Review"
                    if "glassdoor" in url.lower():
                        source_label = "Glassdoor"
                    elif "ambitionbox" in url.lower():
                        source_label = "AmbitionBox"
                    elif "linkedin" in url.lower():
                        source_label = "LinkedIn"
                    elif "levels.fyi" in url.lower():
                        source_label = "Levels.fyi"
                    elif "reddit" in url.lower():
                        source_label = "Reddit"
                    elif "google" in url.lower() or "comparably" in url.lower():
                        source_label = "Review Aggregator"

                    pos_hits = sum(1 for t in POSITIVE_WLB_TERMS if t in combined)
                    neg_hits = sum(1 for t in NEGATIVE_WLB_TERMS if t in combined)
                    sentiment = "positive" if pos_hits > neg_hits else ("negative" if neg_hits > pos_hits else "neutral")
                    rating = _extract_rating(f"{title} {snippet}")

                    collected.append(
                        {
                            "source": source_label,
                            "title": title[:160],
                            "url": url,
                            "snippet": snippet[:320],
                            "sentiment": sentiment,
                            "extracted_rating": rating,
                        }
                    )
    except Exception:
        return []
    return collected[:8]


async def gather_company_intel(db: Session, company_name: str, force_refresh: bool = False) -> CompanyIntel:
    """Return cached or freshly gathered multi-source WLB, Culture, and Comp intelligence."""
    norm = normalize_company_name(company_name)
    existing = db.query(CompanyIntel).filter(CompanyIntel.normalized_name == norm).first()
    if existing and not force_refresh:
        return existing

    evidence = await asyncio.to_thread(_search_company_reviews_sync, company_name)

    glassdoor_ratings = [e["extracted_rating"] for e in evidence if e["source"] == "Glassdoor" and e["extracted_rating"]]
    ambition_ratings = [e["extracted_rating"] for e in evidence if e["source"] == "AmbitionBox" and e["extracted_rating"]]
    all_ratings = [e["extracted_rating"] for e in evidence if e["extracted_rating"]]

    glassdoor_rating = round(sum(glassdoor_ratings) / len(glassdoor_ratings), 2) if glassdoor_ratings else None
    ambition_rating = round(sum(ambition_ratings) / len(ambition_ratings), 2) if ambition_ratings else None

    pos_count = sum(1 for e in evidence if e["sentiment"] == "positive")
    neg_count = sum(1 for e in evidence if e["sentiment"] == "negative")

    base_rating = round(sum(all_ratings) / len(all_ratings), 2) if all_ratings else 3.6
    wlb_score = max(1.5, min(5.0, round(base_rating + (pos_count * 0.22) - (neg_count * 0.35), 2)))
    culture_score = max(1.5, min(5.0, round(base_rating + (pos_count * 0.18) - (neg_count * 0.25), 2)))

    comp_mentions = sum(
        1 for e in evidence if any(k in (e["snippet"] + " " + e["title"]).lower() for k in ["salary", "pay", "compensation", "equity", "levels.fyi"])
    )
    comp_rep = max(2.5, min(5.0, round(3.4 + (comp_mentions * 0.25) - (neg_count * 0.15), 2)))

    pros = []
    cons = []
    for e in evidence:
        snippet = e["snippet"]
        if e["sentiment"] == "positive" and snippet:
            pros.append(f"[{e['source']}] {snippet[:160]}")
        elif e["sentiment"] == "negative" and snippet:
            cons.append(f"[{e['source']}] {snippet[:160]}")

    if not pros:
        pros = ["No major negative WLB alerts found across scanned public sources." if evidence else "Pending deeper review fetch — check attached Glassdoor/LinkedIn links."]
    if not cons and neg_count == 0:
        cons = ["Verify team-specific on-call expectations during recruiter screen."]

    summary = (
        f"Aggregated {len(evidence)} public review/intel sources for {company_name}. "
        f"Estimated WLB: {wlb_score}/5, Culture: {culture_score}/5, Comp Reputation: {comp_rep}/5."
    )

    llm = LLMClient()
    if llm.is_llm_enabled and evidence:
        evidence_blob = "\n".join(f"- ({e['source']}) {e['title']}: {e['snippet']}" for e in evidence)
        llm_summary = await llm.complete(
            "Summarize this company's Work-Life Balance, engineering culture, and compensation signals in 2 factual sentences based strictly on the snippets.",
            evidence_blob,
        )
        if llm_summary and len(llm_summary.strip()) > 20:
            summary = llm_summary.strip()

    if existing:
        intel = existing
    else:
        intel = CompanyIntel(company_name=company_name, normalized_name=norm)
        db.add(intel)

    intel.company_name = company_name
    intel.glassdoor_rating = glassdoor_rating
    intel.ambitionbox_rating = ambition_rating
    intel.wlb_score = wlb_score
    intel.culture_score = culture_score
    intel.comp_reputation_score = comp_rep
    intel.pros = pros[:5]
    intel.cons = cons[:5]
    intel.evidence_sources = evidence
    intel.summary = summary
    db.commit()
    db.refresh(intel)
    return intel
