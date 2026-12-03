import { useState } from "react";
import { AlertTriangle, CheckCircle2, FileDown, Play, ShieldCheck, X } from "lucide-react";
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

  const screenshotName = latestRun?.screenshot_path ? latestRun.screenshot_path.split("/").pop() : null;

  const handleSubmit = async (manualCompleted = false) => {
    setSubmitting(true);
    try {
      await onResolve(application.id, answers, saveToMemory, manualCompleted);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-bold text-white">
              Auto-Apply Execution — {application.job.company_name} ({application.job.title})
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`rounded-full px-2.5 py-0.5 font-medium ${
                  latestRun?.status === "submitted"
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-amber-500/20 text-amber-300"
                }`}
              >
                Status: {latestRun?.status || application.stage}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-0.5 text-slate-300">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                {application.verification_notes}
              </span>
              <a
                href={`/api/applications/${application.id}/tailored-pdf`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-full bg-sky-500/20 px-2.5 py-0.5 text-sky-300 hover:bg-sky-500/30"
              >
                <FileDown className="h-3.5 w-3.5" /> Tailored Resume PDF
              </a>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Success State */}
        {latestRun?.status === "submitted" && (
          <div className="mt-4 flex items-start gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
            <div>
              <div className="font-semibold text-emerald-200">Successfully Applied!</div>
              <p className="mt-1 text-sm text-emerald-300/90">{latestRun.confirmation_text}</p>
            </div>
          </div>
        )}

        {/* Failure / Unknown Data Pause Explanation */}
        {latestRun && latestRun.status !== "submitted" && latestRun.failure_reason && (
          <div className="mt-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              <div>
                <div className="font-semibold text-amber-200">Why Auto-Apply Paused (Page {latestRun.current_page})</div>
                <p className="mt-1 text-sm text-amber-100/90">{latestRun.failure_reason}</p>
              </div>
            </div>

            {pendingFields.length > 0 && (
              <div className="mt-4 space-y-3 border-t border-amber-500/20 pt-4">
                <div className="text-xs font-semibold uppercase tracking-wider text-amber-200">
                  Provide Missing Answers Once (Saved to Self-Learning QA Memory)
                </div>
                {pendingFields.map((field) => (
                  <div key={field.field_id}>
                    <label className="mb-1 block text-xs font-medium text-slate-200">
                      {field.label} {field.required && <span className="text-rose-400">*</span>}
                    </label>
                    {field.options.length > 0 ? (
                      <select
                        value={answers[field.label] || ""}
                        onChange={(e) => setAnswers((prev) => ({ ...prev, [field.label]: e.target.value }))}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                      >
                        <option value="">Select option...</option>
                        {field.options.map((o) => (
                          <option key={o} value={o}>
                            {o}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={answers[field.label] || ""}
                        onChange={(e) => setAnswers((prev) => ({ ...prev, [field.label]: e.target.value }))}
                        placeholder="Enter your answer..."
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                      />
                    )}
                  </div>
                ))}

                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={saveToMemory}
                    onChange={(e) => setSaveToMemory(e.target.checked)}
                    className="rounded border-slate-700"
                  />
                  Remember these answers in QA Memory so future applications never fail on this question
                </label>

                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    onClick={() => handleSubmit(false)}
                    disabled={submitting}
                    className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    <Play className="h-4 w-4" />
                    {submitting ? "Learning & Resuming..." : "Save to Memory & Resume Auto-Apply"}
                  </button>
                  <button
                    onClick={() => handleSubmit(true)}
                    disabled={submitting}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700"
                  >
                    I Submitted Manually — Move to Applied
                  </button>
                </div>
              </div>
            )}

            {pendingFields.length === 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                <a
                  href={application.job.apply_url}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400"
                >
                  Open Portal to Complete Gate
                </a>
                <button
                  onClick={() => handleSubmit(true)}
                  disabled={submitting}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700"
                >
                  Mark Applied
                </button>
              </div>
            )}
          </div>
        )}

        {/* Execution Step Log */}
        {latestRun && (
          <div className="mt-5">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Playwright Step Log</h3>
            <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs">
              {latestRun.steps_log.map((st, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <span
                    className={`mt-0.5 inline-block h-2 w-2 shrink-0 rounded-full ${
                      st.status === "ok" ? "bg-emerald-400" : st.status === "paused" ? "bg-amber-400" : "bg-rose-400"
                    }`}
                  />
                  <span className="font-mono text-slate-400">[{st.step}]</span>
                  <span className="text-slate-200">{st.detail}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {screenshotName && (
          <div className="mt-5">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Portal Snapshot</h3>
            <img
              src={`/api/screenshots/${screenshotName}`}
              alt="Portal snapshot"
              className="w-full rounded-xl border border-slate-800"
            />
          </div>
        )}
      </div>
    </div>
  );
}
