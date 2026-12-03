import { useState } from "react";
import { BookOpen, Plus, Trash2 } from "lucide-react";
import { api } from "../api";
import type { QAMemoryEntry } from "../types";

interface Props {
  entries: QAMemoryEntry[];
  onReload: () => Promise<void>;
}

export function MemoryPage({ entries, onReload }: Props) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [errors, setErrors] = useState<{ question?: string; answer?: string }>({});
  const [saving, setSaving] = useState(false);

  const canSubmit = question.trim().length > 0 && answer.trim().length > 0;

  const handleAdd = async () => {
    const nextErrors: { question?: string; answer?: string } = {};
    if (!question.trim()) nextErrors.question = "Question pattern is required";
    if (!answer.trim()) nextErrors.answer = "Verified answer is required";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      await api.addMemory({ question_pattern: question.trim(), answer: answer.trim(), failure_context: "Added manually" });
      setQuestion("");
      setAnswer("");
      setErrors({});
      await onReload();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    await api.deleteMemory(id);
    await onReload();
  };

  return (
    <div className="space-y-16">
      <section aria-labelledby="memory-heading" className="shadow-card rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <BookOpen className="h-6 w-6 text-blue-600" />
          <h2 id="memory-heading" className="text-[24px] font-bold text-slate-900">
            Q&amp;A Memory
          </h2>
        </div>
        <p className="mt-2 max-w-[68ch] text-[14px] text-slate-600">
          Every time an application pauses on an unknown screening question, your answer is stored here and reused automatically on future forms.
        </p>

        <div className="mt-6 grid grid-cols-4 gap-4 md:grid-cols-8 xl:grid-cols-12">
          <div className="col-span-4 space-y-1 md:col-span-4 xl:col-span-5">
            <label htmlFor="mem-question" className="block text-[14px] font-medium text-slate-800">
              Question Pattern <span className="text-red-700">*</span>
            </label>
            <input
              id="mem-question"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              className="h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-[16px] text-slate-900"
            />
            {errors.question && <p className="text-[12px] text-red-700">{errors.question}</p>}
          </div>

          <div className="col-span-4 space-y-1 md:col-span-4 xl:col-span-5">
            <label htmlFor="mem-answer" className="block text-[14px] font-medium text-slate-800">
              Verified Answer <span className="text-red-700">*</span>
            </label>
            <input
              id="mem-answer"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              className="h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-[16px] text-slate-900"
            />
            {errors.answer && <p className="text-[12px] text-red-700">{errors.answer}</p>}
          </div>

          <div className="col-span-4 flex items-end md:col-span-8 xl:col-span-2">
            <button
              type="button"
              onClick={handleAdd}
              disabled={saving || !canSubmit}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-[14px] font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
            >
              <Plus className="h-4 w-4" /> Save Rule
            </button>
          </div>
        </div>
      </section>

      <section aria-label="Saved Q&A rules" className="space-y-4">
        {entries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-[16px] text-slate-600">
            No saved answers yet. Upload a resume or resolve a paused application to populate your Q&amp;A memory.
          </div>
        ) : (
          entries.map((e) => (
            <article
              key={e.id}
              className="shadow-subtle flex items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6"
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[16px] font-semibold text-slate-900">{e.question_pattern}</h3>
                  <span
                    className={`rounded px-2 py-0.5 text-[12px] font-medium ${
                      e.source === "failure_recovery"
                        ? "bg-orange-100 text-orange-800"
                        : e.source === "resume_seed"
                        ? "bg-blue-100 text-blue-800"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {e.source}
                  </span>
                  <span className="rounded bg-green-100 px-2 py-0.5 text-[12px] font-medium text-green-800">
                    Reused {e.times_reused}x
                  </span>
                </div>
                <p className="max-w-[68ch] text-[14px] text-slate-700">{e.answer}</p>
                {e.failure_context && (
                  <p className="text-[12px] text-slate-600">Source context: {e.failure_context}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => handleDelete(e.id)}
                aria-label={`Delete rule for ${e.question_pattern}`}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
