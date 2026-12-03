import type { Application, JobListing, KanbanStage, Persona, QAMemoryEntry } from "./types";

const BASE = "/api";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, init);
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getPersona: () => req<Persona>("/persona"),
  updatePersona: (body: Partial<Persona>) =>
    req<Persona>("/persona", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  uploadResume: async (file: File): Promise<Persona> => {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(`${BASE}/persona/upload-resume`, { method: "POST", body: form });
    if (!res.ok) throw new Error(await res.text());
    return res.json();
  },

  discoverJobs: (payload: {
    queries: string[];
    locations: string[];
    include_jobspy: boolean;
    include_ats_boards: boolean;
    results_per_query: number;
    enrich_wlb_intel: boolean;
  }) =>
    req<{ discovered_raw: number; inserted_new: number; skipped_duplicates: number; active_feed_count: number }>(
      "/jobs/discover",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    ),

  addManualJob: (payload: {
    company_name: string;
    title: string;
    location: string;
    work_mode: string;
    apply_url: string;
    salary_text: string;
    description: string;
  }) =>
    req<JobListing>("/jobs/manual", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  getFeed: (params?: { work_mode?: string; min_score?: number; high_reward_only?: boolean; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.work_mode && params.work_mode !== "all") qs.set("work_mode", params.work_mode);
    if (params?.min_score) qs.set("min_score", String(params.min_score));
    if (params?.high_reward_only) qs.set("high_reward_only", "true");
    if (params?.search) qs.set("search", params.search);
    return req<JobListing[]>(`/jobs/feed?${qs.toString()}`);
  },

  markNotInterested: (jobId: number) =>
    req<{ status: string }>(`/jobs/${jobId}/not-interested`, { method: "POST" }),

  refreshIntel: (jobId: number) =>
    req<JobListing>(`/jobs/${jobId}/refresh-intel`, { method: "POST" }),

  applyToJob: (jobId: number) =>
    req<Application>(`/jobs/${jobId}/apply`, { method: "POST" }),

  getApplications: () => req<Application[]>("/applications"),

  updateApplicationStage: (
    appId: number,
    payload: { stage: KanbanStage; notes?: string; hr_contact?: string; offered_comp?: string; interview_date?: string }
  ) =>
    req<Application>(`/applications/${appId}/stage`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  resolveApplication: (
    appId: number,
    payload: { answers: Record<string, string>; save_to_memory: boolean; manual_submission_completed: boolean }
  ) =>
    req<Application>(`/applications/${appId}/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  getMemory: () => req<QAMemoryEntry[]>("/memory"),

  addMemory: (payload: { question_pattern: string; answer: string; failure_context?: string }) =>
    req<QAMemoryEntry>("/memory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  deleteMemory: (id: number) => req<{ deleted: number }>(`/memory/${id}`, { method: "DELETE" }),
};
