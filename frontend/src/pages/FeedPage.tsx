import { useState } from "react";
import { BarChart3, Ban, Plus, Rocket, Search, Sparkles, TrendingUp } from "lucide-react";
import { api } from "../api";
import { EvidenceModal } from "../components/EvidenceModal";
import type { Application, JobListing } from "../types";

interface Props {
  jobs: JobListing[];
  onReloadFeed: () => Promise<void>;
  onApplied: (app: Application) => void;
}

export function FeedPage({ jobs, onReloadFeed, onApplied }: Props) {
  const [queries, setQueries] = useState("Senior AI Engineer, Full Stack AI Engineer");
  const [locations, setLocations] = useState("Remote, Hyderabad, India");
  const [discovering, setDiscovering] = useState(false);
  const [discoverySummary, setDiscoverySummary] = useState<string | null>(null);

  const [workMode, setWorkMode] = useState("all");
  const [highRewardOnly, setHighRewardOnly] = useState(false);
  const [search, setSearch] = useState("");

  const [evidenceJob, setEvidenceJob] = useState<JobListing | null>(null);
  const [refreshingId, setRefreshingId] = useState<number | null>(null);
  const [applyingId, setApplyingId] = useState<number | null>(null);

  const [showManual, setShowManual] = useState(false);
  const [manualForm, setManualForm] = useState({
    company_name: "",
    title: "",
    location: "Remote",
    work_mode: "remote",
    apply_url: "",
    salary_text: "",
    description: "",
  });

  const handleDiscover = async () => {
    setDiscovering(true);
    setDiscoverySummary(null);
    try {
      const res = await api.discoverJobs({
        queries: queries.split(",").map((s) => s.trim()).filter(Boolean),
        locations: locations.split(",").map((s) => s.trim()).filter(Boolean),
        include_jobspy: true,
        include_ats_boards: true,
        results_per_query: 10,
        enrich_wlb_intel: true,
      });
      setDiscoverySummary(
        `Scanned ${res.discovered_raw} raw listings → added ${res.inserted_new} new unique jobs (${res.skipped_duplicates} duplicates filtered).`
      );
      await onReloadFeed();
    } catch (err) {
      setDiscoverySummary(`Discovery note: ${String(err)}`);
    } finally {
      setDiscovering(false);
    }
  };

  const handleManualAdd = async () => {
    if (!manualForm.company_name || !manualForm.title || !manualForm.apply_url) return;
    await api.addManualJob(manualForm);
    setShowManual(false);
    setManualForm({ company_name: "", title: "", location: "Remote", work_mode: "remote", apply_url: "", salary_text: "", description: "" });
    await onReloadFeed();
  };

  const handleSeedDemoAts = async () => {
    await api.addManualJob({
      company_name: "Acme AI",
      title: "Senior Applied AI Engineer (Sandbox Test)",
      location: "Remote",
      work_mode: "remote",
      apply_url: `${window.location.origin}/api/demo-ats`,
      salary_text: "$175,000 - $220,000",
      description: "Build production RAG, LangGraph agents, FastAPI backends, React UIs, and AWS infrastructure.",
    });
    await onReloadFeed();
  };

  const handleNotInterested = async (jobId: number) => {
    await api.markNotInterested(jobId);
    await onReloadFeed();
  };

  const handleRefreshIntel = async (jobId: number) => {
    setRefreshingId(jobId);
    try {
      const updated = await api.refreshIntel(jobId);
      setEvidenceJob(updated);
      await onReloadFeed();
    } finally {
      setRefreshingId(null);
    }
  };

  const handleConsciousApply = async (jobId: number) => {
    setApplyingId(jobId);
    try {
      const app = await api.applyToJob(jobId);
      onApplied(app);
      await onReloadFeed();
    } finally {
      setApplyingId(null);
    }
  };

  const filtered = jobs.filter((j) => {
    if (workMode !== "all" && j.work_mode !== workMode) return false;
    if (highRewardOnly && !j.is_high_reward) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      if (!j.title.toLowerCase().includes(q) && !j.company_name.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Discovery Bar */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">Multi-Source Job Discovery Engine</h2>
            <p className="text-xs text-slate-400">
              Aggregates LinkedIn, Indeed, Glassdoor, Naukri (via JobSpy) + Greenhouse/Lever boards, enriches WLB reviews, and hides Applied / Not Interested jobs.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleSeedDemoAts}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              + Load Sandbox ATS Job (Test Auto-Apply)
            </button>
            <button
              onClick={() => setShowManual((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <Plus className="h-3.5 w-3.5" /> Add Job URL
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12">
          <input
            value={queries}
            onChange={(e) => setQueries(e.target.value)}
            placeholder="Target roles (comma separated)"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white md:col-span-5"
          />
          <input
            value={locations}
            onChange={(e) => setLocations(e.target.value)}
            placeholder="Locations (e.g. Remote, Hyderabad)"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white md:col-span-4"
          />
          <button
            onClick={handleDiscover}
            disabled={discovering}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60 md:col-span-3"
          >
            <Sparkles className={`h-4 w-4 ${discovering ? "animate-spin" : ""}`} />
            {discovering ? "Discovering & Ranking..." : "Discover & Rank Jobs"}
          </button>
        </div>

        {discoverySummary && <p className="mt-3 text-xs text-amber-300">{discoverySummary}</p>}

        {showManual && (
          <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-950 p-4 sm:grid-cols-2">
            <input
              placeholder="Company Name *"
              value={manualForm.company_name}
              onChange={(e) => setManualForm({ ...manualForm, company_name: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
            />
            <input
              placeholder="Job Title *"
              value={manualForm.title}
              onChange={(e) => setManualForm({ ...manualForm, title: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
            />
            <input
              placeholder="Apply URL *"
              value={manualForm.apply_url}
              onChange={(e) => setManualForm({ ...manualForm, apply_url: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
            />
            <input
              placeholder="Salary Text (e.g. $180,000 - $220,000)"
              value={manualForm.salary_text}
              onChange={(e) => setManualForm({ ...manualForm, salary_text: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
            />
            <textarea
              placeholder="Job Description *"
              value={manualForm.description}
              onChange={(e) => setManualForm({ ...manualForm, description: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white sm:col-span-2"
              rows={3}
            />
            <button
              onClick={handleManualAdd}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 sm:col-span-2"
            >
              Score & Add to Ranked Feed
            </button>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute top-2.5 left-3 h-4 w-4 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter role or company..."
              className="rounded-xl border border-slate-800 bg-slate-900 py-1.5 pr-3 pl-9 text-sm text-white"
            />
          </div>
          {["all", "remote", "hybrid", "onsite"].map((m) => (
            <button
              key={m}
              onClick={() => setWorkMode(m)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium capitalize ${
                workMode === m ? "bg-slate-100 text-slate-950" : "border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              {m}
            </button>
          ))}
          <button
            onClick={() => setHighRewardOnly((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium ${
              highRewardOnly ? "bg-amber-500 text-slate-950" : "border border-slate-800 bg-slate-900 text-amber-300"
            }`}
          >
            <TrendingUp className="h-3.5 w-3.5" /> High Money & Reward Only
          </button>
        </div>
        <span className="text-xs text-slate-400">Showing {filtered.length} fresh unseen jobs</span>
      </div>

      {/* Ranked Job Cards */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 p-12 text-center">
          <p className="text-sm text-slate-400">
            No unseen jobs in your feed yet. Click <strong>Discover & Rank Jobs</strong> or <strong>Load Sandbox ATS Job</strong> to start!
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((job) => (
            <div key={job.id} className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 transition hover:border-slate-700">
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-amber-500/20 px-2.5 py-1 text-sm font-bold text-amber-300">
                      {job.overall_score.toFixed(0)} / 100
                    </span>
                    <h3 className="text-lg font-bold text-white">{job.title}</h3>
                    {job.is_high_reward && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                        <TrendingUp className="h-3 w-3" /> High Package / Problem Depth
                      </span>
                    )}
                    <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs uppercase text-slate-400">{job.source}</span>
                  </div>

                  <p className="text-sm text-slate-300">
                    <span className="font-semibold text-white">{job.company_name}</span> • {job.location} •{" "}
                    <span className="capitalize text-sky-300">{job.work_mode}</span>
                    {job.salary_text && <span className="ml-2 font-semibold text-amber-300">• {job.salary_text}</span>}
                  </p>

                  {/* Transparent Pillar Badges */}
                  <div className="flex flex-wrap gap-2 text-xs">
                    <span className="rounded-md bg-slate-950 px-2.5 py-1 text-amber-300">Money: {job.money_score.toFixed(0)}</span>
                    <span className="rounded-md bg-slate-950 px-2.5 py-1 text-emerald-300">Skills: {job.skill_score.toFixed(0)}</span>
                    <span className="rounded-md bg-slate-950 px-2.5 py-1 text-sky-300">
                      WLB: {job.wlb_score.toFixed(0)} {job.company_intel ? `(${job.company_intel.wlb_score}/5)` : ""}
                    </span>
                    <span className="rounded-md bg-slate-950 px-2.5 py-1 text-violet-300">Fit: {job.preference_score.toFixed(0)}</span>
                  </div>

                  {/* Quick Why Summary */}
                  {job.ranking_reasons.slice(0, 2).map((r, i) => (
                    <p key={i} className="text-xs text-slate-400">
                      <span className="font-medium text-slate-200">{r.pillar}:</span> {r.detail}
                    </p>
                  ))}

                  {/* Matched Skills */}
                  {job.matched_skills.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {job.matched_skills.slice(0, 8).map((s) => (
                        <span key={s} className="rounded bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-300">
                          {s}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="flex shrink-0 flex-wrap gap-2 lg:flex-col lg:items-end">
                  <button
                    onClick={() => handleConsciousApply(job.id)}
                    disabled={applyingId === job.id}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                  >
                    <Rocket className="h-4 w-4" />
                    {applyingId === job.id ? "Auto-Applying..." : "Conscious Apply"}
                  </button>
                  <button
                    onClick={() => setEvidenceJob(job)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                  >
                    <BarChart3 className="h-3.5 w-3.5 text-sky-400" /> Why This Rank? (Evidence)
                  </button>
                  <button
                    onClick={() => handleNotInterested(job.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 px-3.5 py-1.5 text-xs font-medium text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                  >
                    <Ban className="h-3.5 w-3.5" /> Not Interested
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {evidenceJob && (
        <EvidenceModal
          job={evidenceJob}
          onClose={() => setEvidenceJob(null)}
          onRefreshIntel={handleRefreshIntel}
          refreshing={refreshingId === evidenceJob.id}
        />
      )}
    </div>
  );
}
