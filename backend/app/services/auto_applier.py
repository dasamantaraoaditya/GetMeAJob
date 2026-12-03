from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from playwright.async_api import async_playwright
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.entities import Application, ApplyRun, CandidatePersona, JobListing
from app.services.qa_memory import learn_qa_entry, lookup_qa_answer, seed_qa_memory_from_persona
from app.services.resume_tailor import generate_tailored_application_pack


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _detect_ats_type(url: str) -> str:
    lower = (url or "").lower()
    if "greenhouse.io" in lower:
        return "greenhouse"
    if "lever.co" in lower:
        return "lever"
    if "ashbyhq.com" in lower:
        return "ashby"
    if "myworkdayjobs.com" in lower:
        return "workday"
    if "linkedin.com" in lower:
        return "linkedin"
    return "generic"


async def _extract_visible_form_fields(page) -> list[dict[str, Any]]:
    """Inspect visible inputs, selects, and textareas on the current page."""
    return await page.evaluate(
        """() => {
            const fields = [];
            const elements = Array.from(document.querySelectorAll('input, textarea, select'));
            for (let idx = 0; idx < elements.length; idx++) {
                const el = elements[idx];
                const style = window.getComputedStyle(el);
                if (style.display === 'none' || style.visibility === 'hidden' || el.disabled) continue;
                const type = (el.getAttribute('type') || el.tagName.toLowerCase()).toLowerCase();
                if (['hidden', 'submit', 'button', 'reset', 'image'].includes(type)) continue;

                let labelText = '';
                if (el.id) {
                    const lbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
                    if (lbl) labelText = lbl.innerText.trim();
                }
                if (!labelText) {
                    const parentLabel = el.closest('label');
                    if (parentLabel) labelText = parentLabel.innerText.trim();
                }
                if (!labelText) {
                    const container = el.closest('.field, .form-group, .application-question, div');
                    const prev = container ? container.querySelector('label, .label, legend') : null;
                    if (prev) labelText = prev.innerText.trim();
                }
                if (!labelText) {
                    labelText = el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('name') || `field_${idx}`;
                }

                const options = el.tagName.toLowerCase() === 'select'
                    ? Array.from(el.options).map(o => ({ value: o.value, text: o.text.trim() })).filter(o => o.value)
                    : [];

                const domId = el.getAttribute('data-getmeajob-id') || `gmj_${idx}_${Date.now()}`;
                el.setAttribute('data-getmeajob-id', domId);

                fields.push({
                    dom_id: domId,
                    tag: el.tagName.toLowerCase(),
                    type,
                    name: el.getAttribute('name') || '',
                    id: el.id || '',
                    label: labelText.replace(/\\s+/g, ' ').trim(),
                    required: el.hasAttribute('required') || el.getAttribute('aria-required') === 'true' || labelText.includes('*'),
                    value: el.value || '',
                    options,
                });
            }
            return fields;
        }"""
    )


async def _execute_playwright_apply(
    db: Session,
    run: ApplyRun,
    job: JobListing,
    resume_pdf_path: str,
) -> ApplyRun:
    """Drive multi-page Playwright form filling, pausing cleanly with evidence on unknowns/gates."""
    steps: list[dict[str, Any]] = list(run.steps_log or [])

    def log_step(step: str, status: str, detail: str) -> None:
        steps.append({"timestamp": _now_iso(), "step": step, "status": status, "detail": detail})

    target_url = job.apply_url or job.external_url
    if not target_url or not target_url.startswith("http"):
        run.status = "needs_input"
        run.failure_reason = "No valid HTTP application URL on this job listing."
        run.pending_fields = [
            {
                "field_id": "apply_url",
                "label": "Direct Application Portal URL",
                "field_type": "url",
                "required": True,
                "options": [],
            }
        ]
        log_step("open_portal", "paused", run.failure_reason)
        run.steps_log = steps
        db.commit()
        return run

    screenshot_file = settings.screenshots_dir / f"run_{run.id}_latest.png"

    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=settings.playwright_headless)
            context = await browser.new_context(viewport={"width": 1280, "height": 900})
            page = await context.new_page()
            log_step("launch_browser", "ok", f"Opening {target_url}")

            await page.goto(target_url, wait_until="domcontentloaded", timeout=25000)
            await page.wait_for_timeout(1200)

            for page_num in range(1, 7):
                run.current_page = page_num
                body_text = (await page.inner_text("body") or "").lower()

                # Check confirmation first
                if any(phrase in body_text for phrase in [
                    "application submitted",
                    "thank you for applying",
                    "application received",
                    "we have received your application",
                    "successfully applied",
                ]):
                    await page.screenshot(path=str(screenshot_file), full_page=True)
                    run.screenshot_path = str(screenshot_file.resolve())
                    run.status = "submitted"
                    run.failure_reason = ""
                    run.pending_fields = []
                    run.confirmation_text = "Application confirmation detected on portal."
                    log_step(f"page_{page_num}_confirm", "ok", run.confirmation_text)
                    run.steps_log = steps
                    await browser.close()
                    db.commit()
                    return run

                # Check CAPTCHA / anti-bot / login gate — NEVER bypass; pause & report honestly
                if any(gate in body_text for gate in ["verify you are human", "captcha", "recaptcha", "hcaptcha", "sign in to apply", "sign in to continue"]):
                    await page.screenshot(path=str(screenshot_file), full_page=True)
                    run.screenshot_path = str(screenshot_file.resolve())
                    run.status = "needs_input"
                    run.failure_reason = (
                        f"Paused on Page {page_num}: Portal requires Login/OTP or Human Verification (CAPTCHA). "
                        "Complete verification manually on the portal, then click 'Mark Applied' or provide missing details."
                    )
                    run.pending_fields = []
                    log_step(f"page_{page_num}_gate", "paused", run.failure_reason)
                    run.steps_log = steps
                    await browser.close()
                    db.commit()
                    return run

                # Click an "Apply" CTA if we landed on a job description page with no form yet
                fields = await _extract_visible_form_fields(page)
                if not fields and page_num == 1:
                    apply_btn = page.locator("a:has-text('Apply'), button:has-text('Apply')").first
                    if await apply_btn.count() > 0:
                        await apply_btn.click()
                        await page.wait_for_timeout(1200)
                        fields = await _extract_visible_form_fields(page)
                        log_step("click_apply_cta", "ok", "Navigated from job description to application form.")

                if not fields:
                    await page.screenshot(path=str(screenshot_file), full_page=True)
                    run.screenshot_path = str(screenshot_file.resolve())
                    run.status = "needs_input"
                    run.failure_reason = (
                        f"Paused on Page {page_num}: Could not detect standard HTML form fields (portal may use custom JS/iframe or external auth)."
                    )
                    log_step(f"page_{page_num}_inspect", "paused", run.failure_reason)
                    run.steps_log = steps
                    await browser.close()
                    db.commit()
                    return run

                unknown_fields: list[dict[str, Any]] = []
                filled_count = 0

                for f in fields:
                    selector = f"[{ 'data-getmeajob-id' }='{f['dom_id']}']"
                    ftype = f["type"]
                    label = f["label"]

                    if ftype == "file":
                        if Path(resume_pdf_path).exists():
                            await page.locator(selector).set_input_files(resume_pdf_path)
                            filled_count += 1
                            log_step(f"page_{page_num}_upload", "ok", f"Uploaded tailored resume to '{label}'")
                        continue

                    if f["value"] and ftype not in {"select"}:
                        continue

                    answer, mem_entry, confidence = lookup_qa_answer(db, label, f["name"])
                    if answer is not None:
                        if f["tag"] == "select":
                            # Match option by text or value
                            matched_opt = None
                            for opt in f["options"]:
                                if answer.lower() in opt["text"].lower() or answer.lower() == opt["value"].lower():
                                    matched_opt = opt["value"]
                                    break
                            if matched_opt:
                                await page.locator(selector).select_option(matched_opt)
                                filled_count += 1
                            elif f["required"]:
                                unknown_fields.append({
                                    "field_id": f["name"] or label,
                                    "label": label,
                                    "field_type": "select",
                                    "required": True,
                                    "options": [o["text"] for o in f["options"]],
                                })
                                continue
                        elif ftype in {"checkbox", "radio"}:
                            if answer.lower() in {"yes", "true", "1", "checked"}:
                                await page.locator(selector).check()
                                filled_count += 1
                        else:
                            await page.locator(selector).fill(answer)
                            filled_count += 1

                        if mem_entry:
                            mem_entry.times_reused += 1
                        log_step(f"page_{page_num}_fill", "ok", f"Filled '{label}' (confidence={confidence})")
                    else:
                        if f["required"] or f["tag"] in {"select", "textarea"} or "question" in label.lower():
                            unknown_fields.append({
                                "field_id": f["name"] or label,
                                "label": label,
                                "field_type": "select" if f["tag"] == "select" else ftype,
                                "required": bool(f["required"]),
                                "options": [o["text"] for o in f["options"]],
                            })

                if unknown_fields:
                    await page.screenshot(path=str(screenshot_file), full_page=True)
                    run.screenshot_path = str(screenshot_file.resolve())
                    run.status = "needs_input"
                    labels_preview = ", ".join(u["label"] for u in unknown_fields[:4])
                    run.failure_reason = (
                        f"Paused on Page {page_num}: {len(unknown_fields)} unknown field(s) require your input ({labels_preview}). "
                        "Provide answers once and GetMeAJob will learn them for all future applications."
                    )
                    run.pending_fields = unknown_fields
                    log_step(f"page_{page_num}_paused", "paused", run.failure_reason)
                    run.steps_log = steps
                    await browser.close()
                    db.commit()
                    return run

                # Dry-run safety switch if configured
                if settings.apply_dry_run:
                    await page.screenshot(path=str(screenshot_file), full_page=True)
                    run.screenshot_path = str(screenshot_file.resolve())
                    run.status = "submitted"
                    run.confirmation_text = f"Dry-run completed ({filled_count} fields filled cleanly without final submit)."
                    log_step(f"page_{page_num}_dry_run", "ok", run.confirmation_text)
                    run.steps_log = steps
                    await browser.close()
                    db.commit()
                    return run

                # Advance to next page or submit
                next_btn = page.locator(
                    "button[type='submit'], input[type='submit'], button:has-text('Next'), button:has-text('Continue'), button:has-text('Submit')"
                ).first
                if await next_btn.count() == 0:
                    await page.screenshot(path=str(screenshot_file), full_page=True)
                    run.screenshot_path = str(screenshot_file.resolve())
                    run.status = "needs_input"
                    run.failure_reason = f"Paused on Page {page_num}: Filled {filled_count} fields, but no Next/Submit button was found."
                    log_step(f"page_{page_num}_no_submit", "paused", run.failure_reason)
                    run.steps_log = steps
                    await browser.close()
                    db.commit()
                    return run

                btn_text = (await next_btn.inner_text() or "Submit").strip()
                await next_btn.click()
                await page.wait_for_timeout(1500)
                log_step(f"page_{page_num}_advance", "ok", f"Clicked '{btn_text}' after filling {filled_count} fields.")

            await page.screenshot(path=str(screenshot_file), full_page=True)
            run.screenshot_path = str(screenshot_file.resolve())
            run.status = "needs_input"
            run.failure_reason = "Reached max 6 pages without explicit confirmation banner; inspect screenshot to confirm."
            run.steps_log = steps
            await browser.close()
            db.commit()
            return run

    except Exception as exc:
        run.status = "failed"
        run.failure_reason = f"Automation error on page {run.current_page}: {exc}"
        log_step("runner_error", "error", run.failure_reason)
        run.steps_log = steps
        db.commit()
        return run


async def start_conscious_apply(db: Session, persona: CandidatePersona, job: JobListing) -> Application:
    """User consciously triggers Apply: tailor resume, seed QA memory, create Kanban card, and run Playwright."""
    seed_qa_memory_from_persona(db, persona)
    pack = await generate_tailored_application_pack(persona, job)

    app_record = db.query(Application).filter(Application.job_id == job.id).first()
    if not app_record:
        app_record = Application(job_id=job.id, stage="auto_applying")
        db.add(app_record)

    app_record.tailored_resume_md = str(pack["resume_md"])
    app_record.cover_letter_md = str(pack["cover_letter_md"])
    app_record.tailored_resume_path = str(pack["pdf_path"])
    app_record.hallucination_check_passed = bool(pack["hallucination_check_passed"])
    app_record.verification_notes = str(pack["verification_notes"])
    app_record.stage = "auto_applying"
    db.commit()
    db.refresh(app_record)

    run = ApplyRun(
        application_id=app_record.id,
        status="running",
        ats_type=_detect_ats_type(job.apply_url or job.external_url),
        steps_log=[{"timestamp": _now_iso(), "step": "tailor_resume", "status": "ok", "detail": app_record.verification_notes}],
    )
    db.add(run)
    db.commit()
    db.refresh(run)

    run = await _execute_playwright_apply(db, run, job, app_record.tailored_resume_path)
    if run.status == "submitted":
        app_record.stage = "applied"
        app_record.applied_at = datetime.now(UTC)
    else:
        app_record.stage = "needs_input"
    db.commit()
    db.refresh(app_record)
    return app_record


async def resolve_and_resume_apply(
    db: Session,
    application: Application,
    answers: dict[str, str],
    save_to_memory: bool = True,
    manual_submission_completed: bool = False,
) -> Application:
    """Learn from failure/unknown fields, update QAMemory, and resume end-to-end submission."""
    latest_run = application.runs[0] if application.runs else None

    if save_to_memory:
        for question_label, answer_val in answers.items():
            if answer_val and answer_val.strip():
                learn_qa_entry(
                    db=db,
                    question_pattern=question_label,
                    answer=answer_val.strip(),
                    source="failure_recovery",
                    failure_context=latest_run.failure_reason if latest_run else "User recovery input",
                )

    if manual_submission_completed:
        application.stage = "applied"
        application.applied_at = datetime.now(UTC)
        if latest_run:
            latest_run.status = "submitted"
            latest_run.pending_fields = []
            latest_run.confirmation_text = "Completed by user + learned into QA Memory for future runs."
        db.commit()
        db.refresh(application)
        return application

    new_run = ApplyRun(
        application_id=application.id,
        status="running",
        ats_type=latest_run.ats_type if latest_run else _detect_ats_type(application.job.apply_url),
        steps_log=[
            {
                "timestamp": _now_iso(),
                "step": "learned_recovery",
                "status": "ok",
                "detail": f"Learned {len(answers)} answer(s) into QA Memory; resuming auto-apply.",
            }
        ],
    )
    db.add(new_run)
    db.commit()
    db.refresh(new_run)

    new_run = await _execute_playwright_apply(db, new_run, application.job, application.tailored_resume_path)
    if new_run.status == "submitted":
        application.stage = "applied"
        application.applied_at = datetime.now(UTC)
    else:
        application.stage = "needs_input"
    db.commit()
    db.refresh(application)
    return application
