import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, FileDown, Play, ShieldCheck, X } from "lucide-react";
import type { Application } from "../types";

interface Props {
  application: Application;
  onClose: () => void;
  onResolve: (appId: number, answers: Record<string, string>, saveToMemory: boolean, manualCompleted: boolean) => Promise<void>;
}

export function ApplyFlowModal({ application, onClose, onResolve }: Props) {
  const latestRun = application.runs[0];
  const pendingFields = latestRun?.pending_fields || [];
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const f of pendingFields) init[f.label] = "";
    return init;
  });
  const [saveToMemory, setSaveToMemory] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const screenshotName = latestRun?.screenshot_path ? latestRun.screenshot_path.split("/").pop() : null;
  const missingRequired = pendingFields.filter((f) => f.required && !(answers[f.label] || "").trim());
  const canResume = missingRequired.length === 0;

  const handleSubmit = async (manualCompleted = false) => {
    if (!manualCompleted && !canResume) {
      setErrorMsg(`${missingRequired[0].label} is required before resuming.`);
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await onResolve(application.id, answers, saveToMemory, manualCompleted);
    } catch (err) {
      setErrorMsg(`Could not resume application: ${String(err)}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="apply-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-6"
    >
      <div className="shadow-modal max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-8">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-6">
          <div className="space-y-2">
            <h2 id="apply-modal-title" className="text-[24px] font-bold leading-tight text-slate-900">
              Application Execution &mdash; {application.job.company_name}
            </h2>
            <p className="text-[14px] text-slate-600">{application.job.title}</p>
            <div className="flex flex-wrap items-center gap-2 pt-1 text-[12px] font-medium">
              <span
                className={`rounded px-2 py-1 ${
                  latestRun?.status === "submitted"
                    ? "bg-green-100 text-green-800"
                    : "bg-orange-100 text-orange-800"
                }`}
              >
                Status: {latestRun?.status || application.stage}
              </span>
              <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-slate-700">
                <ShieldCheck className="h-4 w-4 text-green-700" />
                {application.verification_notes}
              </span>
              <a
                href={`/api/applications/${application.id}/tailored-pdf`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[32px] items-center gap-1 rounded bg-blue-50 px-3 py-1 text-blue-700 hover:bg-blue-100"
              >
                <FileDown className="h-4 w-4" /> Tailored Resume PDF
              </a>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close application execution dialog"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Success State */}
        {latestRun?.status === "submitted" && (
          <div className="mt-6 flex items-start gap-3 rounded-xl border border-green-300 bg-green-50 p-4">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-green-700" />
            <div className="space-y-1">
              <div className="text-[16px] font-semibold text-green-900">Successfully Applied</div>
              <p className="max-w-[68ch] text-[14px] text-green-800">{latestRun.confirmation_text}</p>
            </div>
          </div>
        )}

        {/* Paused / Unknown Data State */}
        {latestRun && latestRun.status !== "submitted" && latestRun.failure_reason && (
          <div className="mt-6 rounded-xl border border-orange-300 bg-orange-50 p-6">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-orange-700" />
              <div className="space-y-1">
                <div className="text-[16px] font-semibold text-orange-950">
                  Action Required (Paused on Page {latestRun.current_page})
                </div>
                <p className="max-w-[68ch] text-[14px] text-orange-900">{latestRun.failure_reason}</p>
              </div>
            </div>

            {errorMsg && (
              <div role="alert" className="mt-4 rounded-lg border border-red-300 bg-red-50 p-3 text-[14px] font-medium text-red-800">
                {errorMsg}
              </div>
            )}

            {pendingFields.length > 0 && (
              <div className="mt-6 space-y-4 border-t border-orange-200 pt-6">
                <div className="text-[12px] font-semibold uppercase tracking-wide text-orange-900">
                  Provide Missing Details
                </div>
                {pendingFields.map((field, index) => {
                  const inputId = `pending-field-${index}`;
                  const val = answers[field.label] || "";
                  const showMissing = field.required && !val.trim();
                  return (
                    <div key={field.field_id} className="space-y-1">
                      <label htmlFor={inputId} className="block text-[14px] font-medium text-slate-900">
                        {field.label} {field.required && <span className="text-red-700">*</span>}
                      </label>
                      {field.options.length > 0 ? (
                        <select
                          id={inputId}
                          value={val}
                          onChange={(e) => setAnswers((prev) => ({ ...prev, [field.label]: e.target.value }))}
                          className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[14px] text-slate-900"
                        >
                          <option value="">Select an option</option>
                          {field.options.map((o) => (
                            <option key={o} value={o}>
                              {o}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          id={inputId}
                          type="text"
                          value={val}
                          onChange={(e) => setAnswers((prev) => ({ ...prev, [field.label]: e.target.value }))}
                          className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[14px] text-slate-900"
                        />
                      )}
                      {showMissing && (
                        <p className="text-[12px] text-red-700">{field.label} is required.</p>
                      )}
                    </div>
                  );
                })}

                <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-[14px] text-slate-800">
                  <input
                    type="checkbox"
                    checked={saveToMemory}
                    onChange={(e) => setSaveToMemory(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  Save answers to Q&amp;A memory so future applications do not pause here
                </label>

                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => handleSubmit(false)}
                    disabled={submitting || !canResume}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-6 py-2 text-[14px] font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                  >
                    <Play className="h-4 w-4" />
                    {submitting ? "Resuming..." : "Save & Resume Auto-Apply"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSubmit(true)}
                    disabled={submitting}
                    className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-[14px] font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                  >
                    Mark as Submitted Manually
                  </button>
                </div>
              </div>
            )}

            {pendingFields.length === 0 && (
              <div className="mt-4 flex flex-wrap gap-3">
                <a
                  href={application.job.apply_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-6 py-2 text-[14px] font-semibold text-white hover:bg-blue-700"
                >
                  Open Application Portal <ExternalLink className="h-4 w-4" />
                </a>
                <button
                  type="button"
                  onClick={() => handleSubmit(true)}
                  disabled={submitting}
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-[14px] font-medium text-slate-800 hover:bg-slate-100"
                >
                  Mark as Applied
                </button>
              </div>
            )}
          </div>
        )}

        {/* Step Log */}
        {latestRun && (
          <div className="mt-8 space-y-3">
            <h3 className="text-[12px] font-semibold uppercase tracking-wide text-slate-600">Execution Log</h3>
            <div className="max-h-48 space-y-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-4 text-[12px]">
              {latestRun.steps_log.map((st, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <span
                    className={`mt-1 inline-block h-2 w-2 shrink-0 rounded-full ${
                      st.status === "ok" ? "bg-green-600" : st.status === "paused" ? "bg-orange-600" : "bg-red-600"
                    }`}
                  />
                  <span className="font-mono font-semibold text-slate-700">[{st.step}]</span>
                  <span className="text-slate-700">{st.detail}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {screenshotName && (
          <div className="mt-8 space-y-3">
            <h3 className="text-[12px] font-semibold uppercase tracking-wide text-slate-600">Portal Screenshot</h3>
            <img
              src={`/api/screenshots/${screenshotName}`}
              alt="Portal verification snapshot"
              className="w-full rounded-xl border border-slate-200"
            />
          </div>
        )}
      </div>
    </div>
  );
}
