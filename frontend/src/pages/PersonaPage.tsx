import { useState } from "react";
import { Check, Save, Upload } from "lucide-react";
import { api } from "../api";
import type { Persona } from "../types";

interface Props {
  persona: Persona;
  onUpdated: (p: Persona) => void;
}

export function PersonaPage({ persona, onUpdated }: Props) {
  const [form, setForm] = useState<Persona>(persona);
  const [skillsText, setSkillsText] = useState(persona.skills.join(", "));
  const [rolesText, setRolesText] = useState(persona.target_roles.join(", "));
  const [locText, setLocText] = useState(persona.preferred_locations.join(", "));
  const [breakersText, setBreakersText] = useState(persona.deal_breakers.join(", "));
  const [uploading, setUploading] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  const syncFromPersona = (p: Persona) => {
    setForm(p);
    setSkillsText(p.skills.join(", "));
    setRolesText(p.target_roles.join(", "));
    setLocText(p.preferred_locations.join(", "));
    setBreakersText(p.deal_breakers.join(", "));
  };

  const handleUpload = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      const updated = await api.uploadResume(file);
      syncFromPersona(updated);
      onUpdated(updated);
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async () => {
    const updated = await api.updatePersona({
      name: form.name,
      email: form.email,
      phone: form.phone,
      location: form.location,
      headline: form.headline,
      summary: form.summary,
      linkedin_url: form.linkedin_url,
      github_url: form.github_url,
      portfolio_url: form.portfolio_url,
      years_experience: Number(form.years_experience),
      skills: skillsText.split(",").map((s) => s.trim()).filter(Boolean),
      target_roles: rolesText.split(",").map((s) => s.trim()).filter(Boolean),
      preferred_locations: locText.split(",").map((s) => s.trim()).filter(Boolean),
      min_salary_usd: Number(form.min_salary_usd),
      min_salary_inr_lpa: Number(form.min_salary_inr_lpa),
      money_problem_bias: Number(form.money_problem_bias),
      skill_weight: Number(form.skill_weight),
      wlb_weight: Number(form.wlb_weight),
      notice_period_days: Number(form.notice_period_days),
      work_authorization: form.work_authorization,
      relocation_open: form.relocation_open,
      deal_breakers: breakersText.split(",").map((s) => s.trim()).filter(Boolean),
      custom_requirements: form.custom_requirements,
    });
    syncFromPersona(updated);
    onUpdated(updated);
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 2500);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Resume Upload & Extracted Persona */}
      <div className="space-y-5 lg:col-span-5">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <h2 className="text-base font-bold text-white">1. Upload Resume(s) to Extract Persona</h2>
          <p className="mt-1 text-xs text-slate-400">
            Upload multiple PDF/MD/TXT resumes — skills, metrics, domains, and contact info are merged into your verified Experience Bank.
          </p>
          <label className="mt-4 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-amber-500/50 bg-amber-500/5 px-4 py-5 text-sm font-medium text-amber-300 hover:bg-amber-500/10">
            <Upload className="h-4 w-4" />
            {uploading ? "Extracting Skills & Impact Metrics..." : "Upload Resume (PDF / TXT / MD)"}
            <input
              type="file"
              accept=".pdf,.txt,.md"
              className="hidden"
              onChange={(e) => handleUpload(e.target.files?.[0])}
            />
          </label>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-emerald-400">
            Verified Impact Metrics ({form.impact_metrics.length})
          </h3>
          <ul className="mt-3 space-y-2 text-xs text-slate-300">
            {form.impact_metrics.length ? (
              form.impact_metrics.map((m, i) => (
                <li key={i} className="rounded-lg border border-slate-800 bg-slate-950 p-2.5">
                  • {m}
                </li>
              ))
            ) : (
              <li className="text-slate-500">Upload a resume to extract quantified achievements.</li>
            )}
          </ul>
        </div>
      </div>

      {/* Right: Additional Requirements & Ranking Weights */}
      <div className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900/70 p-6 lg:col-span-7">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-white">2. Candidate Persona & Custom Requirements</h2>
          <button
            onClick={handleSave}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
          >
            {savedBanner ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            {savedBanner ? "Saved & Re-Ranked!" : "Save & Re-Rank Jobs"}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-slate-400">Full Name</label>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Email</label>
            <input
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Phone</label>
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Years of Experience</label>
            <input
              type="number"
              value={form.years_experience}
              onChange={(e) => setForm({ ...form, years_experience: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Min Remote Target (USD / yr)</label>
            <input
              type="number"
              value={form.min_salary_usd}
              onChange={(e) => setForm({ ...form, min_salary_usd: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Min India Package (INR LPA)</label>
            <input
              type="number"
              value={form.min_salary_inr_lpa}
              onChange={(e) => setForm({ ...form, min_salary_inr_lpa: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Notice Period (Days)</label>
            <input
              type="number"
              value={form.notice_period_days}
              onChange={(e) => setForm({ ...form, notice_period_days: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Work Authorization</label>
            <input
              value={form.work_authorization}
              onChange={(e) => setForm({ ...form, work_authorization: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
        </div>

        {/* Ranking Weight Sliders */}
        <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
          <div className="text-xs font-semibold uppercase text-amber-300">Ranking Weights (Personalized Priorities)</div>
          <div>
            <div className="flex justify-between text-xs">
              <span className="text-slate-300">Money / Package & Hard-Problem Reward Bias</span>
              <span className="font-semibold text-amber-300">{Math.round(form.money_problem_bias * 100)}%</span>
            </div>
            <input
              type="range"
              min="0.1"
              max="0.7"
              step="0.05"
              value={form.money_problem_bias}
              onChange={(e) => setForm({ ...form, money_problem_bias: Number(e.target.value) })}
              className="w-full accent-amber-400"
            />
          </div>
          <div>
            <div className="flex justify-between text-xs">
              <span className="text-slate-300">Skill & Hybrid RAG Match Weight</span>
              <span className="font-semibold text-emerald-300">{Math.round(form.skill_weight * 100)}%</span>
            </div>
            <input
              type="range"
              min="0.1"
              max="0.7"
              step="0.05"
              value={form.skill_weight}
              onChange={(e) => setForm({ ...form, skill_weight: Number(e.target.value) })}
              className="w-full accent-emerald-400"
            />
          </div>
          <div>
            <div className="flex justify-between text-xs">
              <span className="text-slate-300">Work-Life Balance & Culture Weight</span>
              <span className="font-semibold text-sky-300">{Math.round(form.wlb_weight * 100)}%</span>
            </div>
            <input
              type="range"
              min="0.1"
              max="0.7"
              step="0.05"
              value={form.wlb_weight}
              onChange={(e) => setForm({ ...form, wlb_weight: Number(e.target.value) })}
              className="w-full accent-sky-400"
            />
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs text-slate-400">Extracted & Custom Skills (comma separated)</label>
            <textarea
              rows={2}
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Target Roles</label>
            <input
              value={rolesText}
              onChange={(e) => setRolesText(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Deal-Breakers (Penalized automatically in feed)</label>
            <input
              value={breakersText}
              onChange={(e) => setBreakersText(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Additional Requirements (Not on resume)</label>
            <textarea
              rows={2}
              value={form.custom_requirements}
              onChange={(e) => setForm({ ...form, custom_requirements: e.target.value })}
              placeholder="e.g. Async remote preferred; onsite fine if Tier-1 compensation + strong engineering WLB..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={form.relocation_open}
              onChange={(e) => setForm({ ...form, relocation_open: e.target.checked })}
            />
            Open to Onsite / Relocation for top compensation & WLB conditions
          </label>
        </div>
      </div>
    </div>
  );
}
