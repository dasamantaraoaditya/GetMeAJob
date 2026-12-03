import { useEffect } from "react";
import { ExternalLink, Info, RefreshCw, ShieldCheck, TrendingUp, X } from "lucide-react";
import type { JobListing } from "../types";

interface Props {
  job: JobListing;
  onClose: () => void;
  onRefreshIntel: (jobId: number) => Promise<void>;
  refreshing: boolean;
}

function ScoreBar({ label, value, barClass }: { label: string; value: number; barClass: string }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[14px]">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="font-semibold text-slate-900">{value.toFixed(0)} / 100</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded bg-slate-200">
        <div
          className={`h-full rounded transition-all duration-200 ${barClass}`}
          style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
        />
      </div>
    </div>
  );
}

export function EvidenceModal({ job, onClose, onRefreshIntel, refreshing }: Props) {
  const intel = job.company_intel;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="evidence-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-6"
    >
      <div className="shadow-modal max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-8">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="evidence-modal-title" className="text-[24px] font-bold leading-tight text-slate-900">
                {job.title}
              </h2>
              {job.is_high_reward && (
                <span className="inline-flex items-center gap-1 rounded bg-green-100 px-2 py-1 text-[12px] font-semibold text-green-800">
                  <TrendingUp className="h-4 w-4" /> High Reward
                </span>
              )}
            </div>
            <p className="text-[14px] text-slate-600">
              {job.company_name} &middot; {job.location} &middot; <span className="capitalize">{job.work_mode}</span>
              {job.salary_text ? ` · ${job.salary_text}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close ranking evidence dialog"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 4-Pillar Score Breakdown */}
        <div className="mt-6 grid grid-cols-1 gap-6 rounded-xl border border-slate-200 bg-slate-50 p-6 sm:grid-cols-2">
          <ScoreBar label="Compensation &amp; Problem Depth" value={job.money_score} barClass="bg-blue-600" />
          <ScoreBar label="Skill Match" value={job.skill_score} barClass="bg-green-600" />
          <ScoreBar label="Work-Life Balance &amp; Culture" value={job.wlb_score} barClass="bg-orange-600" />
          <ScoreBar label="Location &amp; Preferences" value={job.preference_score} barClass="bg-slate-700" />
        </div>

        {/* Ranking Reasoning */}
        <div className="mt-8 space-y-3">
          <h3 className="flex items-center gap-2 text-[20px] font-semibold text-slate-900">
            <Info className="h-5 w-5 text-blue-600" /> Score Breakdown ({job.overall_score.toFixed(0)} / 100)
          </h3>
          <div className="space-y-3">
            {job.ranking_reasons.map((r, idx) => (
              <div
                key={idx}
                className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 text-[14px]"
              >
                <div className="max-w-[68ch] text-slate-700">
                  <span className="font-semibold text-slate-900">{r.pillar}: </span>
                  {r.detail}
                </div>
                <span className="shrink-0 rounded bg-slate-100 px-2 py-1 text-[12px] font-medium text-slate-700">
                  {r.impact}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Skill Coverage */}
        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="mb-3 text-[12px] font-semibold uppercase tracking-wide text-green-800">
              Matched Skills ({job.matched_skills.length})
            </div>
            <div className="flex flex-wrap gap-2">
              {job.matched_skills.length ? (
                job.matched_skills.map((s) => (
                  <span key={s} className="rounded bg-green-100 px-2 py-1 text-[12px] font-medium text-green-800">
                    {s}
                  </span>
                ))
              ) : (
                <span className="text-[14px] text-slate-600">No direct keyword overlap detected.</span>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="mb-3 text-[12px] font-semibold uppercase tracking-wide text-orange-800">
              Missing Skills ({job.missing_skills.length})
            </div>
            <div className="flex flex-wrap gap-2">
              {job.missing_skills.length ? (
                job.missing_skills.map((s) => (
                  <span key={s} className="rounded bg-orange-100 px-2 py-1 text-[12px] font-medium text-orange-800">
                    {s}
                  </span>
                ))
              ) : (
                <span className="text-[14px] text-slate-600">Full coverage across listed skills.</span>
              )}
            </div>
          </div>
        </div>

        {/* Multi-Source WLB & Company Intelligence */}
        <div className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 text-[20px] font-semibold text-slate-900">
              <ShieldCheck className="h-5 w-5 text-blue-600" /> Company Review Evidence
            </h3>
            <button
              type="button"
              onClick={() => onRefreshIntel(job.id)}
              disabled={refreshing}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-[14px] font-medium text-slate-900 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
              {refreshing ? "Refreshing..." : "Refresh Intel"}
            </button>
          </div>

          {intel ? (
            <div className="mt-4 space-y-4">
              <p className="max-w-[68ch] text-[14px] text-slate-700">{intel.summary}</p>
              <div className="flex flex-wrap gap-2 text-[12px] font-medium">
                <span className="rounded bg-white px-3 py-1 text-slate-800 shadow-subtle">WLB: {intel.wlb_score} / 5</span>
                <span className="rounded bg-white px-3 py-1 text-slate-800 shadow-subtle">Culture: {intel.culture_score} / 5</span>
                <span className="rounded bg-white px-3 py-1 text-slate-800 shadow-subtle">
                  Comp Reputation: {intel.comp_reputation_score} / 5
                </span>
                {intel.glassdoor_rating && (
                  <span className="rounded bg-green-100 px-3 py-1 text-green-800">
                    Glassdoor: {intel.glassdoor_rating} / 5
                  </span>
                )}
                {intel.ambitionbox_rating && (
                  <span className="rounded bg-blue-100 px-3 py-1 text-blue-800">
                    AmbitionBox: {intel.ambitionbox_rating} / 5
                  </span>
                )}
              </div>

              {intel.evidence_sources.length > 0 && (
                <div className="space-y-3 pt-2">
                  <div className="text-[12px] font-semibold uppercase tracking-wide text-slate-600">
                    Cited Sources ({intel.evidence_sources.length})
                  </div>
                  {intel.evidence_sources.map((src, i) => (
                    <div key={i} className="rounded-xl border border-slate-200 bg-white p-4 text-[14px]">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-semibold text-blue-700">
                          {src.source} {src.extracted_rating ? `(${src.extracted_rating}/5)` : ""}
                        </span>
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-[44px] items-center gap-1 px-2 text-[14px] font-medium text-blue-700 hover:underline"
                        >
                          Open Source <ExternalLink className="h-4 w-4" />
                        </a>
                      </div>
                      <p className="mt-1 font-medium text-slate-900">{src.title}</p>
                      <p className="mt-1 max-w-[68ch] text-slate-600">{src.snippet}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="mt-3 text-[14px] text-slate-600">
              No review data cached yet. Select &ldquo;Refresh Intel&rdquo; to gather public Glassdoor, LinkedIn, and Google review signals.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
