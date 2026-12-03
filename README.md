# GetMeAJob

An autonomous, local-first, zero-cost AI career command center that transforms your resume into an actionable **Candidate Persona**, discovers high-impact jobs across multiple boards, ranks opportunities with **transparent data-backed evidence** (Compensation + Skill/Problem Depth + WLB/Culture reviews), executes **end-to-end Playwright applications** with **human-in-the-loop pause & continuous self-learning**, and tracks every application in a **Jira-style Kanban pipeline**.

---

## Core Capabilities

1. **Resume Persona Extractor & Custom Preferences**
   - Extracts skills, tools, domains, years of experience, and impact metrics from uploaded PDF/Markdown/TXT resumes.
   - Captures unstated requirements: minimum package (USD/INR), "Money & Hard-Problem" bias, Remote vs. Onsite WLB rules, notice period, visa/relocation, and deal-breakers.

2. **Multi-Source Job Discovery & Smart Suppression**
   - Aggregates jobs via `python-jobspy` (LinkedIn, Indeed, Glassdoor, Naukri, Google Jobs) + direct **Greenhouse / Lever / Ashby** ATS boards.
   - Fingerprints and deduplicates listings across boards.
   - Automatically hides **Already Applied** and **Not Interested** jobs so your feed stays 100% fresh.

3. **Data-Backed Explainable Ranking ("Why This Company?")**
   - Scores every job on 4 transparent dimensions with clickable source evidence:
     - **Money & Reward**: Parsed compensation bands, high-pay/hard-problem indicators.
     - **Skill & Impact Match**: Hybrid BM25 + vector similarity against your Persona.
     - **Work-Life Balance & Culture**: Live multi-source intelligence (Glassdoor, AmbitionBox, LinkedIn, Google/Blind/Reddit review snippets + pros/cons citations).
     - **Preference Fit**: Remote/Hybrid/Onsite, location, and seniority match.

4. **Conscious Apply -> Multi-Page Playwright Runner + Self-Learning Memory**
   - Tailors a zero-hallucination ATS resume PDF for the selected job.
   - Launches a stateful Playwright workflow that fills multi-page ATS forms up to confirmation.
   - **Pause & Explain on Unknowns**: When encountering an unknown required question, login/OTP, or CAPTCHA, it pauses cleanly, saves a screenshot, and explains why.
   - **Continuous Learning (`qa_memory`)**: Providing the answer teaches the RAG Q&A memory so future applications automatically resolve semantically similar questions — driving toward 100% apply success.

5. **Jira-Style Pipeline Dashboard**
   - Interactive Kanban board: `Applied` → `Shortlisted / Got a Call` → `Interview` → `HR Negotiation` → `Got the Job` (plus `Needs Input` for paused auto-apply runs and `Archived / Not Interested`).

---

## Architecture

```text
GetMeAJob/
├── backend/                  # FastAPI + SQLAlchemy + JobSpy + Playwright + RAG QA Memory
│   ├── app/
│   │   ├── api/              # REST endpoints (persona, jobs, intel, apply, kanban, memory)
│   │   ├── core/             # Config, DB (SQLite local-first / Postgres+pgvector ready), LLM provider
│   │   ├── models/           # Relational + vector embedding models
│   │   ├── schemas/          # Pydantic v2 request/response schemas
│   │   └── services/         # Parser, Discovery, Company Intel, Ranker, Tailor, QA Memory, Auto-Applier
│   └── tests/                # Pytest test suite
├── frontend/                 # React 18 + TypeScript + Vite + Tailwind CSS
│   └── src/
│       ├── pages/            # Feed, Jira Kanban, Persona & Preferences, Learning Memory
│       └── components/       # Evidence Drawer, Apply Flow Console, Ticket Detail Modal
├── docker-compose.yml        # Optional PostgreSQL+pgvector & Ollama local LLM stack
└── .env.example              # Zero-cost defaults + optional LLM overrides
```

---

## Quick Start (100% Free Local Setup)

### 1. Backend
```bash
cd backend
python3.13 -m venv ../.venv
source ../.venv/bin/activate
pip install -e ".[dev]"
playwright install chromium
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.
