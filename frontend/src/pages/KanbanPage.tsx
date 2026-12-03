import { useState } from "react";
import { AlertTriangle, Award, ChevronRight, FileDown, MessageSquare, Terminal, X } from "lucide-react";
import { api } from "../api";
import { ApplyFlowModal } from "../components/ApplyFlowModal";
import type { Application, KanbanStage } from "../types";

interface Props {
  applications: Application[];
  onReloadApps: () => Promise<void>;
}

const COLUMNS: Array<{ key: KanbanStage; title: string; accent: string }> = [
  { key: "needs_input", title: "Needs Input (Paused)", accent: "border-amber-500/50 text-amber-300" },
  { key: "applied", title: "Applied", accent: "border-sky-500/50 text-sky-300" },
  { key: "shortlisted_call", title: "Shortlisted / Got a Call", accent: "border-indigo-500/50 text-indigo-300" },
  { key: "interview", title: "Interview", accent: "border-violet-500/50 text-violet-300" },
  { key: "hr_negotiation", title: "HR Negotiation", accent: "border-pink-500/50 text-pink-300" },
  { key: "got_the_job", title: "Got the Job", accent: "border-emerald-500/60 text-emerald-300" },
];

export function KanbanPage({ applications, onReloadApps }: Props) {
  const [selectedApp, setSelectedApp] = useState<Application | null>(null);
  const [inspectRunApp, setInspectRunApp] = useState<Application | null>(null);
  const [draggingId, setDraggingId] = useState<number | null>(null);

  const [notes, setNotes] = useState("");
  const [hrContact, setHrContact] = useState("");
  const [offeredComp, setOfferedComp] = useState("");
  const [interviewDate, setInterviewDate] = useState("");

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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-white">Jira-Style Job Pipeline</h2>
          <p className="text-xs text-slate-400">
            Drag cards across stages or click into any ticket to track HR contacts, interview dates, offered packages, and Playwright recovery logs.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <span className="rounded-lg bg-slate-900 px-3 py-1.5">Total Active: {applications.length}</span>
          <span className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-emerald-300">
            Offers: {applications.filter((a) => a.stage === "got_the_job").length}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 overflow-x-auto pb-4 md:grid-cols-2 xl:grid-cols-6">
        {COLUMNS.map((col) => {
          const items = applications.filter((a) => a.stage === col.key || (col.key === "needs_input" && a.stage === "auto_applying"));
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
              className="flex min-h-[420px] flex-col rounded-2xl border border-slate-800 bg-slate-900/60 p-3"
            >
              <div className={`mb-3 flex items-center justify-between border-b pb-2 text-xs font-bold uppercase tracking-wider ${col.accent}`}>
                <span>{col.title}</span>
                <span className="rounded-full bg-slate-800 px-2 py-0.5 text-slate-200">{items.length}</span>
              </div>

              <div className="space-y-3">
                {items.map((app, idx) => {
                  const nextCol = COLUMNS[COLUMNS.findIndex((c) => c.key === col.key) + 1];
                  return (
                    <div
                      key={app.id}
                      draggable
                      onDragStart={() => setDraggingId(app.id)}
                      className="cursor-grab rounded-xl border border-slate-800 bg-slate-950 p-3 shadow transition hover:border-slate-600"
                    >
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span className="font-mono">GMJ-{app.id}</span>
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-semibold text-amber-300">
                          {app.job.overall_score.toFixed(0)}
                        </span>
                      </div>
                      <h4 className="mt-1 text-sm font-semibold text-white">{app.job.title}</h4>
                      <p className="text-xs text-slate-400">{app.job.company_name}</p>
                      {app.offered_comp && (
                        <div className="mt-1.5 inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300">
                          <Award className="h-3 w-3" /> {app.offered_comp}
                        </div>
                      )}

                      {col.key === "needs_input" && (
                        <button
                          onClick={() => setInspectRunApp(app)}
                          className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                        >
                          <AlertTriangle className="h-3.5 w-3.5" /> Fix Pause & Resume
                        </button>
                      )}

                      <div className="mt-3 flex items-center justify-between gap-1 border-t border-slate-800 pt-2">
                        <button
                          onClick={() => openDetail(app)}
                          className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white"
                        >
                          <MessageSquare className="h-3.5 w-3.5" /> Details
                        </button>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => setInspectRunApp(app)}
                            title="Playwright Logs"
                            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                          >
                            <Terminal className="h-3.5 w-3.5" />
                          </button>
                          {nextCol && col.key !== "needs_input" && (
                            <button
                              key={idx}
                              onClick={() => moveStage(app.id, nextCol.key)}
                              title={`Move to ${nextCol.title}`}
                              className="inline-flex items-center gap-0.5 rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700"
                            >
                              Next <ChevronRight className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Jira Ticket Detail Modal */}
      {selectedApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <div className="flex items-start justify-between border-b border-slate-800 pb-3">
              <div>
                <span className="font-mono text-xs text-slate-400">GMJ-{selectedApp.id}</span>
                <h3 className="text-lg font-bold text-white">{selectedApp.job.title}</h3>
                <p className="text-xs text-slate-400">{selectedApp.job.company_name}</p>
              </div>
              <button onClick={() => setSelectedApp(null)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs text-slate-400">Pipeline Stage</label>
                <select
                  value={selectedApp.stage}
                  onChange={(e) => setSelectedApp({ ...selectedApp, stage: e.target.value as KanbanStage })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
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
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-400">HR / Recruiter Contact</label>
                  <input
                    value={hrContact}
                    onChange={(e) => setHrContact(e.target.value)}
                    placeholder="Name / email / phone"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Offered / Discussed Comp</label>
                  <input
                    value={offeredComp}
                    onChange={(e) => setOfferedComp(e.target.value)}
                    placeholder="e.g. $195k + Equity / 65 LPA"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Interview Date / Round</label>
                <input
                  value={interviewDate}
                  onChange={(e) => setInterviewDate(e.target.value)}
                  placeholder="e.g. Tech System Design — Dec 10, 4:00 PM"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Interview & Negotiation Notes</label>
                <textarea
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Round feedback, questions asked, negotiation leverage..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div className="flex items-center justify-between pt-2">
                <a
                  href={`/api/applications/${selectedApp.id}/tailored-pdf`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs text-sky-400 hover:underline"
                >
                  <FileDown className="h-4 w-4" /> Download Tailored Resume PDF
                </a>
                <button
                  onClick={saveDetail}
                  className="rounded-xl bg-emerald-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  Save Ticket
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
