import { useEffect, useState } from "react";
import { AlertTriangle, Award, ChevronRight, FileDown, MessageSquare, Terminal, X } from "lucide-react";
import { api } from "../api";
import { ApplyFlowModal } from "../components/ApplyFlowModal";
import type { Application, KanbanStage } from "../types";

interface Props {
  applications: Application[];
  onReloadApps: () => Promise<void>;
}

const COLUMNS: Array<{ key: KanbanStage; title: string; badgeClass: string }> = [
  { key: "needs_input", title: "Needs Input", badgeClass: "bg-orange-100 text-orange-800" },
  { key: "applied", title: "Applied", badgeClass: "bg-blue-100 text-blue-800" },
  { key: "shortlisted_call", title: "Shortlisted", badgeClass: "bg-blue-100 text-blue-800" },
  { key: "interview", title: "Interview", badgeClass: "bg-slate-200 text-slate-800" },
  { key: "hr_negotiation", title: "HR Negotiation", badgeClass: "bg-orange-100 text-orange-800" },
  { key: "got_the_job", title: "Got the Job", badgeClass: "bg-green-100 text-green-800" },
];

export function KanbanPage({ applications, onReloadApps }: Props) {
  const [selectedApp, setSelectedApp] = useState<Application | null>(null);
  const [inspectRunApp, setInspectRunApp] = useState<Application | null>(null);
  const [draggingId, setDraggingId] = useState<number | null>(null);

  const [notes, setNotes] = useState("");
  const [hrContact, setHrContact] = useState("");
  const [offeredComp, setOfferedComp] = useState("");
  const [interviewDate, setInterviewDate] = useState("");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && selectedApp) setSelectedApp(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedApp]);

  const openDetail = (app: Application) => {
    setSelectedApp(app);
    setNotes(app.notes || "");
    setHrContact(app.hr_contact || "");
    setOfferedComp(app.offered_comp || "");
    setInterviewDate(app.interview_date || "");
  };

  const moveStage = async (appId: number, stage: KanbanStage) => {
    await api.updateApplicationStage(appId, { stage });
    await onReloadApps();
  };

  const saveDetail = async () => {
    if (!selectedApp) return;
    await api.updateApplicationStage(selectedApp.id, {
      stage: selectedApp.stage,
      notes,
      hr_contact: hrContact,
      offered_comp: offeredComp,
      interview_date: interviewDate,
    });
    setSelectedApp(null);
    await onReloadApps();
  };

  const handleResolve = async (
    appId: number,
    answers: Record<string, string>,
    saveToMemory: boolean,
    manualCompleted: boolean
  ) => {
    const updated = await api.resolveApplication(appId, {
      answers,
      save_to_memory: saveToMemory,
      manual_submission_completed: manualCompleted,
    });
    setInspectRunApp(updated);
    await onReloadApps();
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <h2 className="text-[24px] font-bold text-slate-900">Application Pipeline</h2>
          <p className="max-w-[68ch] text-[14px] text-slate-600">
            Track every application from submission through recruiter calls, interviews, HR negotiation, and final offer.
          </p>
        </div>
        <div className="flex items-center gap-3 text-[14px] font-medium">
          <span className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-slate-800 shadow-subtle">
            Total Active: {applications.length}
          </span>
          <span className="rounded-lg bg-green-100 px-4 py-2 text-green-800">
            Offers: {applications.filter((a) => a.stage === "got_the_job").length}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-4 md:grid-cols-8 xl:grid-cols-12">
        {COLUMNS.map((col, colIdx) => {
          const items = applications.filter(
            (a) => a.stage === col.key || (col.key === "needs_input" && a.stage === "auto_applying")
          );
          const nextCol = COLUMNS[colIdx + 1];

          return (
            <div
              key={col.key}
              onDragOver={(e) => e.preventDefault()}
              onDrop={async () => {
                if (draggingId !== null) {
                  await moveStage(draggingId, col.key);
                  setDraggingId(null);
                }
              }}
              className="col-span-4 flex min-h-[420px] flex-col rounded-2xl border border-slate-200 bg-slate-100/70 p-4 md:col-span-4 xl:col-span-2"
            >
              <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
                <h3 className="text-[12px] font-bold uppercase tracking-wide text-slate-800">{col.title}</h3>
                <span className={`rounded px-2 py-0.5 text-[12px] font-semibold ${col.badgeClass}`}>{items.length}</span>
              </div>

              <div className="space-y-3">
                {items.map((app) => (
                  <article
                    key={app.id}
                    draggable
                    onDragStart={() => setDraggingId(app.id)}
                    className="shadow-subtle cursor-grab rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-300"
                  >
                    <div className="flex items-center justify-between text-[12px] text-slate-600">
                      <span className="font-mono font-medium">GMJ-{app.id}</span>
                      <span className="rounded bg-blue-50 px-2 py-0.5 font-semibold text-blue-700">
                        {app.job.overall_score.toFixed(0)}
                      </span>
                    </div>

                    <h4 className="mt-2 text-[16px] font-semibold leading-snug text-slate-900">{app.job.title}</h4>
                    <p className="mt-1 text-[14px] text-slate-600">{app.job.company_name}</p>

                    {app.offered_comp && (
                      <div className="mt-2 inline-flex items-center gap-1 rounded bg-green-100 px-2 py-1 text-[12px] font-medium text-green-800">
                        <Award className="h-4 w-4" /> {app.offered_comp}
                      </div>
                    )}

                    {col.key === "needs_input" && (
                      <button
                        type="button"
                        onClick={() => setInspectRunApp(app)}
                        className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 py-2 text-[14px] font-semibold text-white hover:bg-blue-700"
                      >
                        <AlertTriangle className="h-4 w-4" /> Resolve &amp; Resume
                      </button>
                    )}

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-200 pt-3">
                      <button
                        type="button"
                        onClick={() => openDetail(app)}
                        className="inline-flex min-h-[44px] items-center gap-1 px-2 text-[14px] font-medium text-slate-700 hover:text-slate-900"
                      >
                        <MessageSquare className="h-4 w-4" /> Details
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setInspectRunApp(app)}
                          aria-label={`View execution log for ${app.job.title}`}
                          className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Terminal className="h-4 w-4" />
                        </button>
                        {nextCol && col.key !== "needs_input" && (
                          <button
                            type="button"
                            onClick={() => moveStage(app.id, nextCol.key)}
                            aria-label={`Move ${app.job.title} to ${nextCol.title}`}
                            className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-[12px] font-semibold text-slate-800 hover:bg-slate-50"
                          >
                            Next <ChevronRight className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Ticket Detail Modal */}
      {selectedApp && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ticket-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-6"
        >
          <div className="shadow-modal w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-8">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <span className="font-mono text-[12px] font-semibold text-slate-600">GMJ-{selectedApp.id}</span>
                <h3 id="ticket-modal-title" className="text-[20px] font-bold text-slate-900">
                  {selectedApp.job.title}
                </h3>
                <p className="text-[14px] text-slate-600">{selectedApp.job.company_name}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedApp(null)}
                aria-label="Close ticket details dialog"
                className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-6 space-y-4">
              <div className="space-y-1">
                <label htmlFor="ticket-stage" className="block text-[14px] font-medium text-slate-800">
                  Pipeline Stage
                </label>
                <select
                  id="ticket-stage"
                  value={selectedApp.stage}
                  onChange={(e) => setSelectedApp({ ...selectedApp, stage: e.target.value as KanbanStage })}
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[14px] text-slate-900"
                >
                  {COLUMNS.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.title}
                    </option>
                  ))}
                  <option value="rejected">Rejected</option>
                  <option value="archived">Archived</option>
                </select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="ticket-hr" className="block text-[14px] font-medium text-slate-800">
                    HR / Recruiter Contact
                  </label>
                  <input
                    id="ticket-hr"
                    value={hrContact}
                    onChange={(e) => setHrContact(e.target.value)}
                    className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[14px] text-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="ticket-comp" className="block text-[14px] font-medium text-slate-800">
                    Offered Compensation
                  </label>
                  <input
                    id="ticket-comp"
                    value={offeredComp}
                    onChange={(e) => setOfferedComp(e.target.value)}
                    className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[14px] text-slate-900"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="ticket-interview" className="block text-[14px] font-medium text-slate-800">
                  Interview Schedule
                </label>
                <input
                  id="ticket-interview"
                  value={interviewDate}
                  onChange={(e) => setInterviewDate(e.target.value)}
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[14px] text-slate-900"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="ticket-notes" className="block text-[14px] font-medium text-slate-800">
                  Interview &amp; Negotiation Notes
                </label>
                <textarea
                  id="ticket-notes"
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white p-3 text-[14px] text-slate-900"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <a
                  href={`/api/applications/${selectedApp.id}/tailored-pdf`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 text-[14px] font-medium text-blue-700 hover:underline"
                >
                  <FileDown className="h-4 w-4" /> Download Tailored Resume PDF
                </a>
                <button
                  type="button"
                  onClick={saveDetail}
                  className="inline-flex min-h-[44px] items-center rounded-xl bg-blue-600 px-6 py-2 text-[14px] font-semibold text-white hover:bg-blue-700"
                >
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {inspectRunApp && (
        <ApplyFlowModal
          application={inspectRunApp}
          onClose={() => setInspectRunApp(null)}
          onResolve={handleResolve}
        />
      )}
    </div>
  );
}
