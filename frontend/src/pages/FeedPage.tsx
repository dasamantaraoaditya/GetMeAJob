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
  const [statusBanner, setStatusBanner] = useState<{ type: "info" | "success" | "error"; text: string } | null>(null);

  const [workMode, setWorkMode] = useState("all");
  const [highRewardOnly, setHighRewardOnly] = useState(false);
  const [search, setSearch] = useState("");

  const [evidenceJob, setEvidenceJob] = useState<JobListing | null>(null);
  const [refreshingId, setRefreshingId] = useState<number | null>(null);
  const [applyingId, setApplyingId] = useState<number | null>(null);

  const [showManual, setShowManual] = useState(false);
  const [manualErrors, setManualErrors] = useState<Record<string, string>>({});
  const [manualForm, setManualForm] = useState({
    company_name: "",
    title: "",
    location: "Remote",
    work_mode: "remote",
    apply_url: "",
    salary_text: "",
    description: "",
  });

  const isManualValid =
    manualForm.company_name.trim().length > 0 &&
    manualForm.title.trim().length > 0 &&
    /^https?:\/\/.+/i.test(manualForm.apply_url.trim()) &&
    manualForm.description.trim().length > 0;

  const handleDiscover = async () => {
    if (!queries.trim()) {
      setStatusBanner({ type: "error", text: "Target role query is required before searching." });
      return;
    }
    setDiscovering(true);
    setStatusBanner({ type: "info", text: "Searching job boards and gathering company review evidence..." });
    try {
      const res = await api.discoverJobs({
        queries: queries.split(",").map((s) => s.trim()).filter(Boolean),
        locations: locations.split(",").map((s) => s.trim()).filter(Boolean),
        include_jobspy: true,
        include_ats_boards: true,
        results_per_query: 10,
        enrich_wlb_intel: true,
      });
      setStatusBanner({
        type: "success",
        text: `Scanned ${res.discovered_raw} listings, added ${res.inserted_new} unique jobs (${res.skipped_duplicates} duplicates filtered).`,
      });
      await onReloadFeed();
    } catch (err) {
      setStatusBanner({ type: "error", text: `Discovery failed: ${String(err)}` });
    } finally {
      setDiscovering(false);
    }
  };

  const handleManualAdd = async () => {
    const errors: Record<string, string> = {};
    if (!manualForm.company_name.trim()) errors.company_name = "Company name is required";
    if (!manualForm.title.trim()) errors.title = "Job title is required";
    if (!/^https?:\/\/.+/i.test(manualForm.apply_url.trim())) errors.apply_url = "Valid URL starting with http:// or https:// is required";
    if (!manualForm.description.trim()) errors.description = "Job description is required";

    setManualErrors(errors);
    if (Object.keys(errors).length > 0) return;

    await api.addManualJob(manualForm);
    setShowManual(false);
    setManualErrors({});
    setManualForm({
      company_name: "",
      title: "",
      location: "Remote",
      work_mode: "remote",
      apply_url: "",
      salary_text: "",
      description: "",
    });
    setStatusBanner({ type: "success", text: "Job scored and added to your ranked feed." });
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
    setStatusBanner({ type: "success", text: "Sandbox test job added to the feed." });
    await onReloadFeed();
  };

  const handleNotInterested = async (jobId: number) => {
    await api.markNotInterested(jobId);
    setStatusBanner({ type: "info", text: "Job hidden permanently from your feed." });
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
    <div className="space-y-16">
      {/* Section 1: Discovery Controls */}
      <section aria-labelledby="discovery-heading" className="shadow-card rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <h2 id="discovery-heading" className="text-[24px] font-bold leading-tight text-slate-900">
              Job Discovery
            </h2>
            <p className="max-w-[68ch] text-[14px] text-slate-600">
              Searches LinkedIn, Indeed, Glassdoor, Naukri, Greenhouse, and Lever, enriches work-life balance evidence, and filters out applied or dismissed listings.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleSeedDemoAts}
              className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-[14px] font-medium text-slate-800 hover:bg-slate-50"
            >
              Load Sandbox Job
            </button>
            <button
              type="button"
              onClick={() => setShowManual((v) => !v)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-[14px] font-medium text-slate-800 hover:bg-slate-50"
            >
              <Plus className="h-4 w-4" /> Add Job URL
            </button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-4 gap-4 md:grid-cols-8 xl:grid-cols-12">
          <div className="col-span-4 space-y-2 md:col-span-4 xl:col-span-5">
            <label htmlFor="discover-roles" className="block text-[14px] font-medium text-slate-800">
              Target Roles <span className="text-red-700">*</span>
            </label>
            <input
              id="discover-roles"
              value={queries}
              onChange={(e) => setQueries(e.target.value)}
              className="h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-[16px] text-slate-900"
            />
          </div>

          <div className="col-span-4 space-y-2 md:col-span-4 xl:col-span-4">
            <label htmlFor="discover-locations" className="block text-[14px] font-medium text-slate-800">
              Locations
            </label>
            <input
              id="discover-locations"
              value={locations}
              onChange={(e) => setLocations(e.target.value)}
              className="h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-[16px] text-slate-900"
            />
          </div>

          <div className="col-span-4 flex items-end md:col-span-8 xl:col-span-3">
            <button
              type="button"
              onClick={handleDiscover}
              disabled={discovering || !queries.trim()}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 text-[16px] font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
            >
              <Sparkles className={`h-5 w-5 ${discovering ? "animate-spin" : ""}`} />
              {discovering ? "Searching..." : "Find & Rank Jobs"}
            </button>
          </div>
        </div>

        {statusBanner && (
          <div
            role="status"
            className={`mt-6 rounded-xl border p-4 text-[14px] font-medium ${
              statusBanner.type === "success"
                ? "border-green-300 bg-green-50 text-green-800"
                : statusBanner.type === "error"
                ? "border-red-300 bg-red-50 text-red-800"
                : "border-blue-300 bg-blue-50 text-blue-800"
            }`}
          >
            {statusBanner.text}
          </div>
        )}

        {showManual && (
          <div className="mt-6 grid grid-cols-4 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-6 md:grid-cols-8">
            <div className="col-span-4 space-y-1">
              <label htmlFor="manual-company" className="block text-[14px] font-medium text-slate-800">
                Company Name <span className="text-red-700">*</span>
              </label>
              <input
                id="manual-company"
                value={manualForm.company_name}
                onChange={(e) => setManualForm({ ...manualForm, company_name: e.target.value })}
                className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[14px] text-slate-900"
              />
              {manualErrors.company_name && <p className="text-[12px] text-red-700">{manualErrors.company_name}</p>}
            </div>

            <div className="col-span-4 space-y-1">
              <label htmlFor="manual-title" className="block text-[14px] font-medium text-slate-800">
                Job Title <span className="text-red-700">*</span>
              </label>
              <input
                id="manual-title"
                value={manualForm.title}
                onChange={(e) => setManualForm({ ...manualForm, title: e.target.value })}
                className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[14px] text-slate-900"
              />
              {manualErrors.title && <p className="text-[12px] text-red-700">{manualErrors.title}</p>}
            </div>

            <div className="col-span-4 space-y-1">
              <label htmlFor="manual-url" className="block text-[14px] font-medium text-slate-800">
                Application URL <span className="text-red-700">*</span>
              </label>
              <input
                id="manual-url"
                type="url"
                value={manualForm.apply_url}
                onChange={(e) => setManualForm({ ...manualForm, apply_url: e.target.value })}
                className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[14px] text-slate-900"
              />
              {manualErrors.apply_url && <p className="text-[12px] text-red-700">{manualErrors.apply_url}</p>}
            </div>

            <div className="col-span-4 space-y-1">
              <label htmlFor="manual-salary" className="block text-[14px] font-medium text-slate-800">
                Compensation Range
              </label>
              <input
                id="manual-salary"
                value={manualForm.salary_text}
                onChange={(e) => setManualForm({ ...manualForm, salary_text: e.target.value })}
                className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[14px] text-slate-900"
              />
            </div>

            <div className="col-span-4 space-y-1 md:col-span-8">
              <label htmlFor="manual-desc" className="block text-[14px] font-medium text-slate-800">
                Job Description <span className="text-red-700">*</span>
              </label>
              <textarea
                id="manual-desc"
                rows={3}
                value={manualForm.description}
                onChange={(e) => setManualForm({ ...manualForm, description: e.target.value })}
                className="w-full rounded-xl border border-slate-300 bg-white p-3 text-[14px] text-slate-900"
              />
              {manualErrors.description && <p className="text-[12px] text-red-700">{manualErrors.description}</p>}
            </div>

            <div className="col-span-4 md:col-span-8">
              <button
                type="button"
                onClick={handleManualAdd}
                disabled={!isManualValid}
                className="inline-flex h-11 items-center rounded-xl bg-blue-600 px-6 text-[14px] font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
              >
                Score &amp; Add Job
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Section 2: Ranked Feed */}
      <section aria-labelledby="feed-heading" className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 id="feed-heading" className="text-[24px] font-bold text-slate-900">
              Ranked Matches
            </h2>
            <p className="text-[14px] text-slate-600">Showing {filtered.length} unseen opportunities sorted by total score.</p>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <label htmlFor="feed-search" className="block text-[12px] font-medium text-slate-700">
                Search Feed
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-500" />
                <input
                  id="feed-search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-11 rounded-xl border border-slate-300 bg-white pr-4 pl-9 text-[14px] text-slate-900"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by work mode">
              {["all", "remote", "hybrid", "onsite"].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setWorkMode(m)}
                  className={`min-h-[44px] rounded-xl px-4 text-[14px] font-medium capitalize ${
                    workMode === m
                      ? "bg-slate-900 text-white"
                      : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {m}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setHighRewardOnly((v) => !v)}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-[14px] font-medium ${
                  highRewardOnly
                    ? "bg-green-700 text-white"
                    : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
                }`}
              >
                <TrendingUp className="h-4 w-4" /> High Reward
              </button>
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <p className="mx-auto max-w-[60ch] text-[16px] text-slate-600">
              No unseen jobs match your current filters. Run <strong>Find &amp; Rank Jobs</strong> or <strong>Load Sandbox Job</strong> above to populate your feed.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-6 md:grid-cols-8 xl:grid-cols-12">
            {filtered.map((job) => (
              <article
                key={job.id}
                className="shadow-card col-span-4 flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 md:col-span-8 xl:col-span-12"
              >
                <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-start">
                  {/* Strict Left-Aligned Card Structure: Title -> Description -> Meta */}
                  <div className="space-y-3">
                    {/* Title */}
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="rounded-lg bg-blue-50 px-3 py-1 text-[14px] font-bold text-blue-700">
                        {job.overall_score.toFixed(0)} / 100
                      </span>
                      <h3 className="text-[20px] font-bold leading-snug text-slate-900">{job.title}</h3>
                      {job.is_high_reward && (
                        <span className="inline-flex items-center gap-1 rounded bg-green-100 px-2 py-1 text-[12px] font-semibold text-green-800">
                          <TrendingUp className="h-4 w-4" /> High Reward
                        </span>
                      )}
                    </div>

                    {/* Description */}
                    <div className="max-w-[70ch] space-y-1 text-[14px] text-slate-600">
                      <p className="font-medium text-slate-800">
                        {job.company_name} &middot; {job.location} &middot; <span className="capitalize">{job.work_mode}</span>
                        {job.salary_text ? ` · ${job.salary_text}` : ""}
                      </p>
                      {job.ranking_reasons[0] && (
                        <p>{job.ranking_reasons[0].detail}</p>
                      )}
                    </div>

                    {/* Meta Information */}
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-[12px] font-medium">
                      <span className="rounded bg-slate-100 px-2 py-1 text-slate-800">Comp: {job.money_score.toFixed(0)}</span>
                      <span className="rounded bg-slate-100 px-2 py-1 text-slate-800">Skills: {job.skill_score.toFixed(0)}</span>
                      <span className="rounded bg-slate-100 px-2 py-1 text-slate-800">
                        WLB: {job.wlb_score.toFixed(0)} {job.company_intel ? `(${job.company_intel.wlb_score}/5)` : ""}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-1 uppercase text-slate-600">{job.source}</span>
                      {job.matched_skills.slice(0, 5).map((s) => (
                        <span key={s} className="rounded bg-green-50 px-2 py-1 text-green-800">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Action Hierarchy: 1 Primary CTA + 2 Secondary Actions */}
                  <div className="flex shrink-0 flex-col gap-2 sm:flex-row lg:flex-col lg:items-stretch">
                    <button
                      type="button"
                      onClick={() => handleConsciousApply(job.id)}
                      disabled={applyingId === job.id}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-2 text-[14px] font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <Rocket className="h-4 w-4" />
                      {applyingId === job.id ? "Applying..." : "Apply Now"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEvidenceJob(job)}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-[14px] font-medium text-slate-800 hover:bg-slate-50"
                    >
                      <BarChart3 className="h-4 w-4 text-blue-600" /> View Evidence
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNotInterested(job.id)}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-[14px] font-medium text-slate-600 hover:border-red-300 hover:text-red-700"
                    >
                      <Ban className="h-4 w-4" /> Not Interested
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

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
