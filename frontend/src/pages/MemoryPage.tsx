import { useState } from "react";
import { Brain, Plus, Trash2 } from "lucide-react";
import { api } from "../api";
import type { QAMemoryEntry } from "../types";

interface Props {
  entries: QAMemoryEntry[];
  onReload: () => Promise<void>;
}

export function MemoryPage({ entries, onReload }: Props) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");

  const handleAdd = async () => {
    if (!question.trim() || !answer.trim()) return;
    await api.addMemory({ question_pattern: question, answer, failure_context: "Added manually by candidate" });
    setQuestion("");
    setAnswer("");
    await onReload();
  };

  const handleDelete = async (id: number) => {
    await api.deleteMemory(id);
    await onReload();
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="flex items-center gap-2">
          <Brain className="h-5 w-5 text-violet-400" />
          <h2 className="text-base font-bold text-white">Self-Learning Auto-Apply QA Memory (RAG Store)</h2>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Every time an application pauses on an unknown screening question or failure, your answer is embedded and saved here so future Playwright runs resolve similar questions automatically.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Question pattern (e.g. 'What is your current CTC?')"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white md:col-span-5"
          />
          <input
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder="Verified answer"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white md:col-span-5"
          />
          <button
            onClick={handleAdd}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-violet-500 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-400 md:col-span-2"
          >
            <Plus className="h-4 w-4" /> Teach
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {entries.map((e) => (
          <div key={e.id} className="flex items-start justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-white">{e.question_pattern}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    e.source === "failure_recovery"
                      ? "bg-amber-500/20 text-amber-300"
                      : e.source === "resume_seed"
                      ? "bg-sky-500/20 text-sky-300"
                      : "bg-violet-500/20 text-violet-300"
                  }`}
                >
                  {e.source}
                </span>
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300">
                  Reused {e.times_reused}x
                </span>
              </div>
              <p className="text-sm text-emerald-200">{e.answer}</p>
              {e.failure_context && <p className="text-xs text-slate-400">Learned from: {e.failure_context}</p>}
            </div>
            <button
              onClick={() => handleDelete(e.id)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
