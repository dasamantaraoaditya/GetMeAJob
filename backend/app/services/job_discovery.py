import asyncio
import hashlib
import re
from typing import Any

import httpx
from bs4 import BeautifulSoup
from jobspy import scrape_jobs
from sqlalchemy.orm import Session

from app.models.entities import Application, CandidatePersona, JobListing
from app.services.company_intel import gather_company_intel, normalize_company_name
from app.services.ranking_engine import score_job_against_persona
from app.services.resume_parser import extract_skills

# Curated high-paying, remote-friendly & engineering-strong public ATS boards (free direct JSON APIs)
DEFAULT_ATS_BOARDS: list[dict[str, str]] = [
    {"provider": "greenhouse", "slug": "anthropic", "company": "Anthropic"},
    {"provider": "greenhouse", "slug": "scaleai", "company": "Scale AI"},
    {"provider": "greenhouse", "slug": "databricks", "company": "Databricks"},
    {"provider": "greenhouse", "slug": "airtable", "company": "Airtable"},
    {"provider": "greenhouse", "slug": "gitlab", "company": "GitLab"},
    {"provider": "lever", "slug": "palantir", "company": "Palantir"},
]


def build_job_fingerprint(company_name: str, title: str, location: str, apply_url: str) -> str:
    norm_company = normalize_company_name(company_name)
    norm_title = re.sub(r"[^a-z0-9]+", " ", title.lower()).strip()
    norm_loc = re.sub(r"[^a-z0-9]+", " ", (location or "remote").lower()).strip()
    key = f"{norm_company}|{norm_title}|{norm_loc}"
    if not norm_company or not norm_title:
        key = apply_url.strip().lower()
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


def infer_work_mode(location: str, description: str, is_remote_flag: bool | None = None) -> str:
    if is_remote_flag:
        return "remote"
    blob = f"{location} {description[:600]}".lower()
    if any(k in blob for k in ["remote", "work from home", "wfh", "anywhere", "distributed"]):
        return "remote"
    if "hybrid" in blob:
        return "hybrid"
    if location.strip():
        return "onsite"
    return "unknown"


def parse_salary_from_text(text: str) -> tuple[float | None, float | None, str, str]:
    if not text:
        return None, None, "USD", ""
    # USD band e.g. $150,000 - $220,000 or $150k - $200k
    usd_m = re.search(r"\$\s*(\d{2,3})[,kK]?(?:\s*,\d{3})?\s*(?:-|to|–)\s*\$?\s*(\d{2,3})[,kK]?(?:\s*,\d{3})?", text)
    if usd_m:
        low = float(usd_m.group(1))
        high = float(usd_m.group(2))
        if low < 1000:
            low *= 1000
        if high < 1000:
            high *= 1000
        return low, high, "USD", usd_m.group(0)

    # INR LPA e.g. 40 - 65 LPA or ₹40L - ₹60L
    inr_m = re.search(r"(?:₹|INR|Rs\.?)?\s*(\d{1,3}(?:\.\d+)?)\s*(?:-|to|–)\s*(\d{1,3}(?:\.\d+)?)\s*(?:LPA|lakhs?)", text, re.I)
    if inr_m:
        return float(inr_m.group(1)), float(inr_m.group(2)), "INR_LPA", inr_m.group(0)

    return None, None, "USD", ""


def _run_jobspy_sync(query: str, location: str, results_wanted: int) -> list[dict[str, Any]]:
    sites = ["indeed", "linkedin", "glassdoor"]
    if "india" in location.lower() or "hyderabad" in location.lower() or "bengaluru" in location.lower():
        sites.append("naukri")

    try:
        df = scrape_jobs(
            site_name=sites,
            search_term=query,
            location=location,
            results_wanted=results_wanted,
            hours_old=168,
            country_indeed="India" if "india" in location.lower() or "hyderabad" in location.lower() else "USA",
        )
    except Exception:
        return []

    records: list[dict[str, Any]] = []
    if df is None or df.empty:
        return records

    for _, row in df.iterrows():
        title = str(row.get("title") or "").strip()
        company = str(row.get("company") or "").strip()
        if not title or not company or title == "nan" or company == "nan":
            continue
        loc = str(row.get("location") or location or "")
        if loc == "nan":
            loc = location
        desc = str(row.get("description") or "")
        if desc == "nan":
            desc = ""
        job_url = str(row.get("job_url") or "")
        direct_url = str(row.get("job_url_direct") or job_url)
        if direct_url == "nan":
            direct_url = job_url

        min_amt = row.get("min_amount")
        max_amt = row.get("max_amount")
        sal_min = float(min_amt) if min_amt is not None and str(min_amt) != "nan" else None
        sal_max = float(max_amt) if max_amt is not None and str(max_amt) != "nan" else None
        currency = str(row.get("currency") or "USD")
        if currency == "nan":
            currency = "USD"
        sal_text = f"{currency} {int(sal_min):,} - {int(sal_max):,}" if sal_min and sal_max else ""
        if not sal_min:
            sal_min, sal_max, currency, sal_text = parse_salary_from_text(desc)

        is_remote = bool(row.get("is_remote")) if row.get("is_remote") is not None else None
        records.append(
            {
                "source": str(row.get("site") or "jobspy"),
                "external_url": job_url,
                "apply_url": direct_url or job_url,
                "company_name": company,
                "title": title,
                "location": loc,
                "work_mode": infer_work_mode(loc, desc, is_remote),
                "salary_min": sal_min,
                "salary_max": sal_max,
                "salary_currency": currency,
                "salary_text": sal_text,
                "description": desc,
            }
        )
    return records


async def _fetch_greenhouse_board(company: str, slug: str, queries: list[str]) -> list[dict[str, Any]]:
    url = f"https://boards-api.greenhouse.io/v1/boards/{slug}/jobs?content=true"
    results: list[dict[str, Any]] = []
    q_tokens = [tok for q in queries for tok in q.lower().split() if len(tok) > 2]
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.get(url)
            if resp.status_code != 200:
                return []
            jobs = resp.json().get("jobs", [])
            for item in jobs:
                title = item.get("title", "")
                if q_tokens and not any(tok in title.lower() for tok in q_tokens):
                    continue
                loc = (item.get("location") or {}).get("name", "Remote")
                raw_html = item.get("content", "") or ""
                desc = BeautifulSoup(raw_html, "lxml").get_text(" ", strip=True)
                sal_min, sal_max, curr, sal_text = parse_salary_from_text(desc)
                abs_url = item.get("absolute_url", "")
                results.append(
                    {
                        "source": "greenhouse",
                        "external_url": abs_url,
                        "apply_url": abs_url,
                        "company_name": company,
                        "title": title,
                        "location": loc,
                        "work_mode": infer_work_mode(loc, desc),
                        "salary_min": sal_min,
                        "salary_max": sal_max,
                        "salary_currency": curr,
                        "salary_text": sal_text,
                        "description": desc[:8000],
                    }
                )
                if len(results) >= 6:
                    break
    except Exception:
        return []
    return results


async def _fetch_lever_board(company: str, slug: str, queries: list[str]) -> list[dict[str, Any]]:
    url = f"https://api.lever.co/v0/postings/{slug}?mode=json"
    results: list[dict[str, Any]] = []
    q_tokens = [tok for q in queries for tok in q.lower().split() if len(tok) > 2]
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.get(url)
            if resp.status_code != 200:
                return []
            jobs = resp.json()
            for item in jobs:
                title = item.get("text", "")
                if q_tokens and not any(tok in title.lower() for tok in q_tokens):
                    continue
                loc = (item.get("categories") or {}).get("location", "Remote")
                desc = item.get("descriptionPlain", "") or ""
                sal_min, sal_max, curr, sal_text = parse_salary_from_text(desc)
                hosted_url = item.get("hostedUrl", "")
                apply_url = item.get("applyUrl") or hosted_url
                results.append(
                    {
                        "source": "lever",
                        "external_url": hosted_url,
                        "apply_url": apply_url,
                        "company_name": company,
                        "title": title,
                        "location": loc,
                        "work_mode": infer_work_mode(loc, desc),
                        "salary_min": sal_min,
                        "salary_max": sal_max,
                        "salary_currency": curr,
                        "salary_text": sal_text,
                        "description": desc[:8000],
                    }
                )
                if len(results) >= 6:
                    break
    except Exception:
        return []
    return results


async def discover_and_rank_jobs(
    db: Session,
    persona: CandidatePersona,
    queries: list[str],
    locations: list[str],
    include_jobspy: bool = True,
    include_ats_boards: bool = True,
    ats_companies: list[dict[str, str]] | None = None,
    results_per_query: int = 12,
    enrich_wlb_intel: bool = True,
) -> dict[str, Any]:
    """Discover jobs across sources, deduplicate against seen/applied/suppressed, enrich WLB intel, and rank."""
    raw_jobs: list[dict[str, Any]] = []

    if include_jobspy:
        tasks = [
            asyncio.to_thread(_run_jobspy_sync, q, loc, results_per_query)
            for q in queries[:3]
            for loc in locations[:2]
        ]
        batches = await asyncio.gather(*tasks, return_exceptions=True)
        for batch in batches:
            if isinstance(batch, list):
                raw_jobs.extend(batch)

    if include_ats_boards:
        boards = ats_companies if ats_companies else DEFAULT_ATS_BOARDS
        ats_tasks = []
        for b in boards:
            provider = b.get("provider", "greenhouse").lower()
            if provider == "greenhouse":
                ats_tasks.append(_fetch_greenhouse_board(b["company"], b["slug"], queries))
            elif provider == "lever":
                ats_tasks.append(_fetch_lever_board(b["company"], b["slug"], queries))
        ats_batches = await asyncio.gather(*ats_tasks, return_exceptions=True)
        for batch in ats_batches:
            if isinstance(batch, list):
                raw_jobs.extend(batch)

    existing_fps = {row[0] for row in db.query(JobListing.fingerprint).all()}
    applied_job_ids = {row[0] for row in db.query(Application.job_id).all()}

    inserted = 0
    skipped_duplicates = 0
    intel_cache: dict[str, Any] = {}

    for item in raw_jobs:
        fp = build_job_fingerprint(item["company_name"], item["title"], item["location"], item["apply_url"])
        if fp in existing_fps:
            skipped_duplicates += 1
            continue
        existing_fps.add(fp)

        norm_comp = normalize_company_name(item["company_name"])
        intel = intel_cache.get(norm_comp)
        if intel is None and enrich_wlb_intel:
            intel = await gather_company_intel(db, item["company_name"])
            intel_cache[norm_comp] = intel

        req_skills = extract_skills(f"{item['title']} {item['description']}")
        job = JobListing(
            fingerprint=fp,
            source=item["source"],
            external_url=item["external_url"][:990],
            apply_url=item["apply_url"][:990],
            company_name=item["company_name"][:195],
            title=item["title"][:295],
            location=item["location"][:195],
            work_mode=item["work_mode"],
            salary_min=item["salary_min"],
            salary_max=item["salary_max"],
            salary_currency=item["salary_currency"][:15],
            salary_text=item["salary_text"][:195],
            description=item["description"],
            required_skills=req_skills,
            company_intel_id=intel.id if intel else None,
        )
        score_job_against_persona(job, persona, intel)
        db.add(job)
        inserted += 1

    db.commit()

    # Re-score active unseen feed items cleanly
    active_count = (
        db.query(JobListing)
        .filter(JobListing.is_suppressed.is_(False))
        .filter(~JobListing.id.in_(applied_job_ids) if applied_job_ids else True)
        .count()
    )
    return {
        "discovered_raw": len(raw_jobs),
        "inserted_new": inserted,
        "skipped_duplicates": skipped_duplicates,
        "active_feed_count": active_count,
    }
