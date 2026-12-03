import socket
import threading
import time
from pathlib import Path

import pytest
import uvicorn
from fastapi.testclient import TestClient

from app.core.database import Base, engine
from app.main import app


@pytest.fixture(autouse=True)
def clean_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def test_persona_upload_ranking_and_suppression():
    client = TestClient(app)

    sample_resume = (
        "Aditya Dasamantharao\n"
        "dasamantarao.aditya@gmail.com | +91-8978015596 | Hyderabad, India\n"
        "Summary\n"
        "Full-stack software engineer with 8+ years of experience in Java, Spring Boot, Python, FastAPI, React, Generative AI, Agentic AI, and AWS.\n"
        "Experience\n"
        "Aug 2022 - Present\n"
        "Velocity Clinical Research\n"
        "• Pioneered generative AI solution for clinical trial agreement automation using LLMs and Palantir.\n"
        "• Reduced deployment time by 87% and maintained 99.5% uptime.\n"
    )
    resp = client.post(
        "/api/persona/upload-resume",
        files={"file": ("resume.txt", sample_resume.encode("utf-8"), "text/plain")},
    )
    assert resp.status_code == 200
    persona = resp.json()
    assert persona["name"] == "Aditya Dasamantharao"
    assert "Python" in persona["skills"]
    assert "Generative AI" in persona["skills"]
    assert persona["years_experience"] >= 8.0

    # Update extra preferences (money/hard-problem bias + notice period)
    pref_resp = client.put(
        "/api/persona",
        json={"min_salary_usd": 140000, "money_problem_bias": 0.5, "notice_period_days": 30},
    )
    assert pref_resp.status_code == 200
    assert pref_resp.json()["min_salary_usd"] == 140000

    # Add two jobs manually (mocking WLB intel skip via monkeypatch isn't needed; manual endpoint handles network errors gracefully)
    job1 = client.post(
        "/api/jobs/manual",
        json={
            "company_name": "Anthropic",
            "title": "Senior Agentic AI & Distributed Systems Engineer",
            "location": "Remote",
            "work_mode": "remote",
            "apply_url": "https://example.com/jobs/1",
            "salary_text": "$190,000 - $240,000",
            "description": "Build distributed LLM and RAG platform infrastructure with Python, FastAPI, React, and AWS.",
        },
    ).json()

    job2 = client.post(
        "/api/jobs/manual",
        json={
            "company_name": "LowPay Co",
            "title": "Junior Support Engineer",
            "location": "Onsite",
            "work_mode": "onsite",
            "apply_url": "https://example.com/jobs/2",
            "salary_text": "$40,000 - $50,000",
            "description": "Manual ticketing and unpaid overtime 996 culture.",
        },
    ).json()

    assert job1["overall_score"] > job2["overall_score"]
    assert job1["is_high_reward"] is True
    assert len(job1["ranking_reasons"]) >= 3

    # Suppress job2 ("Not Interested") and verify it disappears from feed
    sup = client.post(f"/api/jobs/{job2['id']}/not-interested")
    assert sup.status_code == 200
    feed = client.get("/api/jobs/feed").json()
    feed_ids = [j["id"] for j in feed]
    assert job1["id"] in feed_ids
    assert job2["id"] not in feed_ids


def test_end_to_end_playwright_pause_learn_resume_and_kanban():
    # Boot a real local uvicorn instance so Playwright drives genuine HTTP multi-page navigation
    port = _free_port()
    config = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning")
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()

    # Wait until server responds
    import httpx
    for _ in range(30):
        try:
            if httpx.get(f"http://127.0.0.1:{port}/api/health").status_code == 200:
                break
        except Exception:
            time.sleep(0.2)

    try:
        client = TestClient(app)
        client.put(
            "/api/persona",
            json={
                "name": "Aditya Dasamantharao",
                "email": "dasamantarao.aditya@gmail.com",
                "phone": "+91-8978015596",
                "location": "Hyderabad, India",
                "skills": ["Python", "FastAPI", "RAG", "LangGraph", "React", "Java", "Spring Boot"],
                "years_experience": 8,
                "notice_period_days": 30,
            },
        )

        job = client.post(
            "/api/jobs/manual",
            json={
                "company_name": "Acme AI",
                "title": "Senior Applied AI Engineer",
                "location": "Remote",
                "work_mode": "remote",
                "apply_url": f"http://127.0.0.1:{port}/api/demo-ats",
                "salary_text": "$170,000 - $210,000",
                "description": "Production RAG, LangGraph, FastAPI, Python, React.",
            },
        ).json()

        # 1. Consciously apply -> fills Page 1, advances to Page 2, pauses on unknown RAG question!
        app_res = client.post(f"/api/jobs/{job['id']}/apply")
        assert app_res.status_code == 200
        application = app_res.json()
        assert application["stage"] == "needs_input"
        assert application["hallucination_check_passed"] is True
        assert Path(application["tailored_resume_path"]).exists()

        latest_run = application["runs"][0]
        assert latest_run["status"] == "needs_input"
        assert latest_run["current_page"] == 2
        assert "unknown field" in latest_run["failure_reason"].lower()
        assert len(latest_run["pending_fields"]) >= 1
        unknown_label = latest_run["pending_fields"][0]["label"]

        # 2. Provide answer + learn into QA Memory -> resumes automatically to Page 2 submit confirmation!
        resolve_res = client.post(
            f"/api/applications/{application['id']}/resolve",
            json={
                "answers": {
                    unknown_label: "Built hybrid BM25 + pgvector RAG and LLM evaluation pipelines in production at Velocity Clinical Research."
                },
                "save_to_memory": True,
                "manual_submission_completed": False,
            },
        )
        assert resolve_res.status_code == 200
        resumed_app = resolve_res.json()
        assert resumed_app["stage"] == "applied"
        assert resumed_app["runs"][0]["status"] == "submitted"
        assert "confirmation" in resumed_app["runs"][0]["confirmation_text"].lower()

        # 3. Verify applied job is removed from active discovery feed
        feed_ids = [j["id"] for j in client.get("/api/jobs/feed").json()]
        assert job["id"] not in feed_ids

        # 4. Verify QAMemory learned the new answer and reused it
        mem = client.get("/api/memory").json()
        learned = [m for m in mem if m["source"] == "failure_recovery"]
        assert len(learned) == 1
        assert learned[0]["times_reused"] >= 1

        # 5. Move ticket across Jira Kanban stages -> HR Negotiation -> Got the Job
        stage_upd = client.patch(
            f"/api/applications/{application['id']}/stage",
            json={
                "stage": "hr_negotiation",
                "offered_comp": "$195,000 + Equity",
                "hr_contact": "recruiter@acme.ai",
            },
        )
        assert stage_upd.status_code == 200
        assert stage_upd.json()["stage"] == "hr_negotiation"
        assert stage_upd.json()["offered_comp"] == "$195,000 + Equity"
    finally:
        server.should_exit = True
        thread.join(timeout=3)
