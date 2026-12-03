import { useEffect, useState } from "react";
import { BookOpen, Briefcase, Kanban, UserCheck } from "lucide-react";
import { api } from "./api";
import { ApplyFlowModal } from "./components/ApplyFlowModal";
import { FeedPage } from "./pages/FeedPage";
import { KanbanPage } from "./pages/KanbanPage";
import { MemoryPage } from "./pages/MemoryPage";
import { PersonaPage } from "./pages/PersonaPage";
import type { Application, JobListing, Persona, QAMemoryEntry } from "./types";

type Tab = "feed" | "kanban" | "persona" | "memory";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "feed", label: "Ranked Feed" },
  { id: "kanban", label: "Pipeline Board" },
  { id: "persona", label: "Profile & Preferences" },
  { id: "memory", label: "Q&A Memory" },
];

export function App() {
  const [tab, setTab] = useState<Tab>("feed");
  const [persona, setPersona] = useState<Persona | null>(null);
  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [memory, setMemory] = useState<QAMemoryEntry[]>([]);
  const [activeApplyModal, setActiveApplyModal] = useState<Application | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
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
      setError(`Backend service is unreachable (${String(e)}). Confirm FastAPI is running on port 8000.`);
    } finally {
      setLoading(false);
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

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setTab(TABS[(idx + 1) % TABS.length].id);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setTab(TABS[(idx - 1 + TABS.length) % TABS.length].id);
    }
  };

  const pausedCount = applications.filter((a) => a.stage === "needs_input").length;

  const getTabCount = (id: Tab) => {
    if (id === "feed") return `(${jobs.length})`;
    if (id === "kanban") return `(${applications.length})`;
    if (id === "memory") return `(${memory.length})`;
    return "";
  };

  const getTabIcon = (id: Tab) => {
    if (id === "feed") return <Briefcase className="h-4 w-4" />;
    if (id === "kanban") return <Kanban className="h-4 w-4" />;
    if (id === "persona") return <UserCheck className="h-4 w-4" />;
    return <BookOpen className="h-4 w-4" />;
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar: 60% Neutral White/Grey, 30% Dark Slate Text, 10% Blue Primary Accent */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-[20px] font-bold text-white">
              G
            </div>
            <div>
              <h1 className="text-[20px] font-bold leading-tight text-slate-900">GetMeAJob</h1>
              <p className="text-[12px] text-slate-600">
                {persona ? `${persona.name} · ${persona.skills.length} verified skills` : "Career Pipeline Tracker"}
              </p>
            </div>
          </div>

          <nav role="tablist" aria-label="Primary sections" className="flex flex-wrap gap-2">
            {TABS.map((t, idx) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-[14px] font-semibold ${
                    active
                      ? "bg-blue-600 text-white"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {getTabIcon(t.id)}
                  <span>
                    {t.label} {getTabCount(t.id)}
                  </span>
                  {t.id === "kanban" && pausedCount > 0 && (
                    <span className="rounded bg-orange-600 px-2 py-0.5 text-[12px] font-bold text-white">
                      {pausedCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-8 sm:px-8">
        {loading && (
          <div role="status" className="mb-6 rounded-xl border border-blue-200 bg-blue-50 p-4 text-[14px] font-medium text-blue-800">
            Loading workspace data...
          </div>
        )}

        {error && (
          <div role="alert" className="mb-6 rounded-xl border border-red-300 bg-red-50 p-4 text-[14px] font-medium text-red-800">
            {error}
          </div>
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
