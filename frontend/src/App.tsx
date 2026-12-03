import { useEffect, useState } from "react";
import { Brain, Kanban, Radar, UserCheck } from "lucide-react";
import { api } from "./api";
import { ApplyFlowModal } from "./components/ApplyFlowModal";
import { FeedPage } from "./pages/FeedPage";
import { KanbanPage } from "./pages/KanbanPage";
import { MemoryPage } from "./pages/MemoryPage";
import { PersonaPage } from "./pages/PersonaPage";
import type { Application, JobListing, Persona, QAMemoryEntry } from "./types";

type Tab = "feed" | "kanban" | "persona" | "memory";

export function App() {
  const [tab, setTab] = useState<Tab>("feed");
  const [persona, setPersona] = useState<Persona | null>(null);
  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [memory, setMemory] = useState<QAMemoryEntry[]>([]);
  const [activeApplyModal, setActiveApplyModal] = useState<Application | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = async () => {
    try {
      const [p, j, a, m] = await Promise.all([
        api.getPersona(),
        api.getFeed(),
        api.getApplications(),
        api.getMemory(),
      ]);
      setPersona(p);
      setJobs(j);
      setApplications(a);
      setMemory(m);
      setError(null);
    } catch (e) {
      setError(`Backend not reachable yet (${String(e)}). Start FastAPI on port 8000.`);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const reloadFeed = async () => {
    setJobs(await api.getFeed());
  };

  const reloadApps = async () => {
    setApplications(await api.getApplications());
  };

  const reloadMem = async () => {
    setMemory(await api.getMemory());
  };

  const handleResolveFromModal = async (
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
    setActiveApplyModal(updated);
    await Promise.all([reloadApps(), reloadFeed(), reloadMem()]);
  };

  const pausedCount = applications.filter((a) => a.stage === "needs_input").length;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500 font-black text-slate-950">
              G
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white">GetMeAJob</h1>
              <p className="text-[11px] text-slate-400">
                {persona ? `${persona.name} • ${persona.skills.length} verified skills` : "Autonomous Career Command Center"}
              </p>
            </div>
          </div>

          <nav className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setTab("feed")}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold ${
                tab === "feed" ? "bg-amber-500 text-slate-950" : "text-slate-300 hover:bg-slate-900"
              }`}
            >
              <Radar className="h-4 w-4" /> Ranked Feed ({jobs.length})
            </button>
            <button
              onClick={() => setTab("kanban")}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold ${
                tab === "kanban" ? "bg-amber-500 text-slate-950" : "text-slate-300 hover:bg-slate-900"
              }`}
            >
              <Kanban className="h-4 w-4" /> Pipeline Board ({applications.length})
              {pausedCount > 0 && (
                <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] text-white">{pausedCount}</span>
              )}
            </button>
            <button
              onClick={() => setTab("persona")}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold ${
                tab === "persona" ? "bg-amber-500 text-slate-950" : "text-slate-300 hover:bg-slate-900"
              }`}
            >
              <UserCheck className="h-4 w-4" /> Persona & Preferences
            </button>
            <button
              onClick={() => setTab("memory")}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold ${
                tab === "memory" ? "bg-amber-500 text-slate-950" : "text-slate-300 hover:bg-slate-900"
              }`}
            >
              <Brain className="h-4 w-4" /> Learning Memory ({memory.length})
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6">
        {error && (
          <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>
        )}

        {tab === "feed" && (
          <FeedPage
            jobs={jobs}
            onReloadFeed={reloadFeed}
            onApplied={(app) => {
              setActiveApplyModal(app);
              void reloadApps();
              void reloadMem();
            }}
          />
        )}
        {tab === "kanban" && <KanbanPage applications={applications} onReloadApps={reloadApps} />}
        {tab === "persona" && persona && (
          <PersonaPage
            persona={persona}
            onUpdated={(p) => {
              setPersona(p);
              void reloadFeed();
              void reloadMem();
            }}
          />
        )}
        {tab === "memory" && <MemoryPage entries={memory} onReload={reloadMem} />}
      </main>

      {activeApplyModal && (
        <ApplyFlowModal
          application={activeApplyModal}
          onClose={() => setActiveApplyModal(null)}
          onResolve={handleResolveFromModal}
        />
      )}
    </div>
  );
}

export default App;
