import { ExternalLink, RefreshCw, ShieldCheck, Sparkles, TrendingUp, X } from "lucide-react";
import type { JobListing } from "../types";

interface Props {
  job: JobListing;
  onClose: () => void;
  onRefreshIntel: (jobId: number) => Promise<void>;
  refreshing: boolean;
}

function ScoreBar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs">
        <span className="text-slate-300">{label}</span>
        <span className="font-semibold text-white">{value.toFixed(0)}/100</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
      </div>
    </div>
  );
}

export function EvidenceModal({ job, onClose, onRefreshIntel, refreshing }: Props) {
  const intel = job.company_intel;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-white">{job.title}</h2>
              {job.is_high_reward && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-medium text-amber-300">
                  <TrendingUp className="h-3 w-3" /> High Reward & Impact
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-slate-400">
              {job.company_name} • {job.location} • <span className="capitalize">{job.work_mode}</span>
              {job.salary_text ? ` • ${job.salary_text}` : ""}
            </p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 4-Pillar Score Breakdown */}
        <div className="mt-5 grid grid-cols-1 gap-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4 sm:grid-cols-2">
          <ScoreBar label="Money & Problem Complexity" value={job.money_score} color="bg-amber-400" />
          <ScoreBar label="Skill & Hybrid RAG Match" value={job.skill_score} color="bg-emerald-400" />
          <ScoreBar label="Work-Life Balance & Culture" value={job.wlb_score} color="bg-sky-400" />
          <ScoreBar label="Location & Preference Fit" value={job.preference_score} color="bg-violet-400" />
        </div>

        {/* Ranking Reasoning */}
        <div className="mt-5">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-300">
            <Sparkles className="h-4 w-4 text-amber-400" /> Why This Rank ({job.overall_score.toFixed(0)}/100)
          </h3>
          <div className="space-y-2">
            {job.ranking_reasons.map((r, idx) => (
              <div key={idx} className="flex items-start justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2 text-sm">
                <div>
                  <span className="font-semibold text-white">{r.pillar}: </span>
                  <span className="text-slate-300">{r.detail}</span>
                </div>
                <span className="shrink-0 rounded bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-200">{r.impact}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Skill Coverage */}
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-800 p-3">
            <div className="mb-2 text-xs font-semibold uppercase text-emerald-400">Matched Skills ({job.matched_skills.length})</div>
            <div className="flex flex-wrap gap-1.5">
              {job.matched_skills.length ? (
                job.matched_skills.map((s) => (
                  <span key={s} className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-300">
                    {s}
                  </span>
                ))
              ) : (
                <span className="text-xs text-slate-500">No direct keyword overlap detected</span>
              )}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 p-3">
            <div className="mb-2 text-xs font-semibold uppercase text-amber-400">Missing / Stretch Skills ({job.missing_skills.length})</div>
            <div className="flex flex-wrap gap-1.5">
              {job.missing_skills.length ? (
                job.missing_skills.map((s) => (
                  <span key={s} className="rounded-md bg-amber-500/15 px-2 py-0.5 text-xs text-amber-300">
                    {s}
                  </span>
                ))
              ) : (
                <span className="text-xs text-slate-500">Full coverage on listed skills!</span>
              )}
            </div>
          </div>
        </div>

        {/* Multi-Source WLB & Company Intelligence */}
        <div className="mt-6 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-sky-300">
              <ShieldCheck className="h-4 w-4" /> Company WLB & Review Evidence
            </h3>
            <button
              onClick={() => onRefreshIntel(job.id)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              {refreshing ? "Gathering Reviews..." : "Refresh Live Intel"}
            </button>
          </div>

          {intel ? (
            <div className="mt-3 space-y-3">
              <p className="text-sm text-slate-300">{intel.summary}</p>
              <div className="flex flex-wrap gap-3 text-xs">
                <span className="rounded-md bg-slate-800 px-2.5 py-1 text-slate-200">WLB: {intel.wlb_score}/5</span>
                <span className="rounded-md bg-slate-800 px-2.5 py-1 text-slate-200">Culture: {intel.culture_score}/5</span>
                <span className="rounded-md bg-slate-800 px-2.5 py-1 text-slate-200">Comp Rep: {intel.comp_reputation_score}/5</span>
                {intel.glassdoor_rating && (
                  <span className="rounded-md bg-emerald-500/20 px-2.5 py-1 text-emerald-300">Glassdoor ~{intel.glassdoor_rating}/5</span>
                )}
                {intel.ambitionbox_rating && (
                  <span className="rounded-md bg-sky-500/20 px-2.5 py-1 text-sky-300">AmbitionBox ~{intel.ambitionbox_rating}/5</span>
                )}
              </div>

              {intel.evidence_sources.length > 0 && (
                <div className="space-y-2 pt-2">
                  <div className="text-xs font-semibold uppercase text-slate-400">Cited Sources ({intel.evidence_sources.length})</div>
                  {intel.evidence_sources.map((src, i) => (
                    <div key={i} className="rounded-lg border border-slate-800 bg-slate-900 p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sky-300">
                          {src.source} {src.extracted_rating ? `(${src.extracted_rating}/5)` : ""}
                        </span>
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-slate-400 hover:text-white"
                        >
                          Source <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                      <p className="mt-1 font-medium text-slate-200">{src.title}</p>
                      <p className="mt-0.5 text-slate-400">{src.snippet}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="mt-2 text-sm text-slate-400">No review data cached yet. Click "Refresh Live Intel" to fetch public Glassdoor/LinkedIn/Google review signals.</p>
          )}
        </div>
      </div>
    </div>
  );
}
