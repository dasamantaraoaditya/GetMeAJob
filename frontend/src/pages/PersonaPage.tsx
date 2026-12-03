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
  const [breakersText, setBreakersText] = useState(persona.deal_breakers.join(", "));
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const syncFromPersona = (p: Persona) => {
    setForm(p);
    setSkillsText(p.skills.join(", "));
    setRolesText(p.target_roles.join(", "));
    setBreakersText(p.deal_breakers.join(", "));
  };

  const handleUpload = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    setStatus(null);
    try {
      const updated = await api.uploadResume(file);
      syncFromPersona(updated);
      onUpdated(updated);
      setStatus({ type: "success", text: `Resume "${file.name}" parsed and merged into your profile.` });
    } catch (err) {
      setStatus({ type: "error", text: `Resume parsing failed: ${String(err)}` });
    } finally {
      setUploading(false);
    }
  };

  const validate = () => {
    const nextErrors: Record<string, string> = {};
    if (!form.name.trim()) nextErrors.name = "Full name is required";
    if (!form.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      nextErrors.email = "Valid email address is required";
    }
    if (form.min_salary_usd < 0) nextErrors.min_salary_usd = "Minimum USD salary must be 0 or greater";
    if (form.min_salary_inr_lpa < 0) nextErrors.min_salary_inr_lpa = "Minimum INR LPA must be 0 or greater";
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const canSubmit = form.name.trim().length > 0 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim());

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(true);
    setStatus(null);
    try {
      const updated = await api.updatePersona({
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        location: form.location.trim(),
        headline: form.headline.trim(),
        summary: form.summary.trim(),
        linkedin_url: form.linkedin_url.trim(),
        github_url: form.github_url.trim(),
        portfolio_url: form.portfolio_url.trim(),
        years_experience: Number(form.years_experience),
        skills: skillsText.split(",").map((s) => s.trim()).filter(Boolean),
        target_roles: rolesText.split(",").map((s) => s.trim()).filter(Boolean),
        min_salary_usd: Number(form.min_salary_usd),
        min_salary_inr_lpa: Number(form.min_salary_inr_lpa),
        money_problem_bias: Number(form.money_problem_bias),
        skill_weight: Number(form.skill_weight),
        wlb_weight: Number(form.wlb_weight),
        notice_period_days: Number(form.notice_period_days),
        work_authorization: form.work_authorization.trim(),
        relocation_open: form.relocation_open,
        deal_breakers: breakersText.split(",").map((s) => s.trim()).filter(Boolean),
        custom_requirements: form.custom_requirements.trim(),
      });
      syncFromPersona(updated);
      onUpdated(updated);
      setStatus({ type: "success", text: "Profile saved and all active jobs re-ranked." });
    } catch (err) {
      setStatus({ type: "error", text: `Could not save profile: ${String(err)}` });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-4 gap-8 md:grid-cols-8 xl:grid-cols-12">
      {/* Left Column: Resume Upload & Extracted Impact */}
      <div className="col-span-4 space-y-6 md:col-span-8 xl:col-span-5">
        <section aria-labelledby="upload-heading" className="shadow-card rounded-2xl border border-slate-200 bg-white p-6">
          <h2 id="upload-heading" className="text-[20px] font-bold text-slate-900">
            1. Resume Upload
          </h2>
          <p className="mt-2 max-w-[60ch] text-[14px] text-slate-600">
            Upload one or more PDF, TXT, or Markdown resumes. Skills, years of experience, and quantified impact metrics are merged into your verified profile.
          </p>
          <label
            htmlFor="resume-file-input"
            className="mt-6 flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-blue-600 bg-blue-50 px-4 py-4 text-[14px] font-semibold text-blue-700 hover:bg-blue-100"
          >
            <Upload className="h-5 w-5" />
            {uploading ? "Extracting Skills & Metrics..." : "Upload Resume (PDF, TXT, MD)"}
            <input
              id="resume-file-input"
              type="file"
              accept=".pdf,.txt,.md"
              className="sr-only"
              onChange={(e) => handleUpload(e.target.files?.[0])}
            />
          </label>
        </section>

        <section aria-labelledby="metrics-heading" className="shadow-card rounded-2xl border border-slate-200 bg-white p-6">
          <h2 id="metrics-heading" className="text-[20px] font-bold text-slate-900">
            Verified Impact Metrics ({form.impact_metrics.length})
          </h2>
          <ul className="mt-4 space-y-3 text-[14px] text-slate-700">
            {form.impact_metrics.length ? (
              form.impact_metrics.map((m, i) => (
                <li key={i} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  {m}
                </li>
              ))
            ) : (
              <li className="text-slate-600">Upload a resume to extract measurable achievements.</li>
            )}
          </ul>
        </section>
      </div>

      {/* Right Column: Candidate Profile & Requirements */}
      <section aria-labelledby="persona-heading" className="shadow-card col-span-4 space-y-6 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 md:col-span-8 xl:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <h2 id="persona-heading" className="text-[24px] font-bold text-slate-900">
              2. Candidate Persona &amp; Preferences
            </h2>
            <p className="mt-1 text-[14px] text-slate-600">
              Define compensation targets, work-life balance rules, and custom requirements.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !canSubmit}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-6 py-2 text-[14px] font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
          >
            {status?.type === "success" ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            {saving ? "Saving..." : "Save & Re-Rank"}
          </button>
        </div>

        {status && (
          <div
            role="status"
            className={`rounded-xl border p-4 text-[14px] font-medium ${
              status.type === "success"
                ? "border-green-300 bg-green-50 text-green-800"
                : "border-red-300 bg-red-50 text-red-800"
            }`}
          >
            {status.text}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="p-name" className="block text-[14px] font-medium text-slate-800">
              Full Name <span className="text-red-700">*</span>
            </label>
            <input
              id="p-name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[14px] text-slate-900"
            />
            {errors.name && <p className="text-[12px] text-red-700">{errors.name}</p>}
          </div>

          <div className="space-y-1">
            <label htmlFor="p-email" className="block text-[14px] font-medium text-slate-800">
              Email Address <span className="text-red-700">*</span>
            </label>
            <input
              id="p-email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[14px] text-slate-900"
            />
            {errors.email && <p className="text-[12px] text-red-700">{errors.email}</p>}
          </div>

          <div className="space-y-1">
            <label htmlFor="p-phone" className="block text-[14px] font-medium text-slate-800">
              Phone Number
            </label>
            <input
              id="p-phone"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[14px] text-slate-900"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="p-yoe" className="block text-[14px] font-medium text-slate-800">
              Years of Experience
            </label>
            <input
              id="p-yoe"
              type="number"
              value={form.years_experience}
              onChange={(e) => setForm({ ...form, years_experience: Number(e.target.value) })}
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[14px] text-slate-900"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="p-usd" className="block text-[14px] font-medium text-slate-800">
              Minimum Remote Salary (USD / yr)
            </label>
            <input
              id="p-usd"
              type="number"
              value={form.min_salary_usd}
              onChange={(e) => setForm({ ...form, min_salary_usd: Number(e.target.value) })}
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[14px] text-slate-900"
            />
            {errors.min_salary_usd && <p className="text-[12px] text-red-700">{errors.min_salary_usd}</p>}
          </div>

          <div className="space-y-1">
            <label htmlFor="p-inr" className="block text-[14px] font-medium text-slate-800">
              Minimum India Package (INR LPA)
            </label>
            <input
              id="p-inr"
              type="number"
              value={form.min_salary_inr_lpa}
              onChange={(e) => setForm({ ...form, min_salary_inr_lpa: Number(e.target.value) })}
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[14px] text-slate-900"
            />
            {errors.min_salary_inr_lpa && <p className="text-[12px] text-red-700">{errors.min_salary_inr_lpa}</p>}
          </div>

          <div className="space-y-1">
            <label htmlFor="p-notice" className="block text-[14px] font-medium text-slate-800">
              Notice Period (Days)
            </label>
            <input
              id="p-notice"
              type="number"
              value={form.notice_period_days}
              onChange={(e) => setForm({ ...form, notice_period_days: Number(e.target.value) })}
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[14px] text-slate-900"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="p-auth" className="block text-[14px] font-medium text-slate-800">
              Work Authorization
            </label>
            <input
              id="p-auth"
              value={form.work_authorization}
              onChange={(e) => setForm({ ...form, work_authorization: e.target.value })}
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[14px] text-slate-900"
            />
          </div>
        </div>

        {/* Ranking Weights */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-6">
          <div className="text-[14px] font-bold text-slate-900">Ranking Weights</div>

          <div className="space-y-1">
            <div className="flex justify-between text-[14px]">
              <label htmlFor="w-money" className="font-medium text-slate-800">
                Compensation &amp; Problem Complexity
              </label>
              <span className="font-semibold text-blue-700">{Math.round(form.money_problem_bias * 100)}%</span>
            </div>
            <input
              id="w-money"
              type="range"
              min="0.1"
              max="0.7"
              step="0.05"
              value={form.money_problem_bias}
              onChange={(e) => setForm({ ...form, money_problem_bias: Number(e.target.value) })}
              className="h-6 w-full accent-blue-600"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[14px]">
              <label htmlFor="w-skill" className="font-medium text-slate-800">
                Skill Match Weight
              </label>
              <span className="font-semibold text-green-700">{Math.round(form.skill_weight * 100)}%</span>
            </div>
            <input
              id="w-skill"
              type="range"
              min="0.1"
              max="0.7"
              step="0.05"
              value={form.skill_weight}
              onChange={(e) => setForm({ ...form, skill_weight: Number(e.target.value) })}
              className="h-6 w-full accent-green-600"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[14px]">
              <label htmlFor="w-wlb" className="font-medium text-slate-800">
                Work-Life Balance &amp; Culture Weight
              </label>
              <span className="font-semibold text-orange-700">{Math.round(form.wlb_weight * 100)}%</span>
            </div>
            <input
              id="w-wlb"
              type="range"
              min="0.1"
              max="0.7"
              step="0.05"
              value={form.wlb_weight}
              onChange={(e) => setForm({ ...form, wlb_weight: Number(e.target.value) })}
              className="h-6 w-full accent-orange-600"
            />
          </div>
        </div>

        <div className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="p-skills" className="block text-[14px] font-medium text-slate-800">
              Skills (Comma-Separated)
            </label>
            <textarea
              id="p-skills"
              rows={2}
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-[14px] text-slate-900"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="p-roles" className="block text-[14px] font-medium text-slate-800">
              Target Roles
            </label>
            <input
              id="p-roles"
              value={rolesText}
              onChange={(e) => setRolesText(e.target.value)}
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[14px] text-slate-900"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="p-breakers" className="block text-[14px] font-medium text-slate-800">
              Deal-Breaker Keywords
            </label>
            <input
              id="p-breakers"
              value={breakersText}
              onChange={(e) => setBreakersText(e.target.value)}
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[14px] text-slate-900"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="p-custom" className="block text-[14px] font-medium text-slate-800">
              Additional Requirements
            </label>
            <textarea
              id="p-custom"
              rows={2}
              value={form.custom_requirements}
              onChange={(e) => setForm({ ...form, custom_requirements: e.target.value })}
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-[14px] text-slate-900"
            />
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-[14px] font-medium text-slate-800">
            <input
              type="checkbox"
              checked={form.relocation_open}
              onChange={(e) => setForm({ ...form, relocation_open: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300"
            />
            Open to onsite or relocation for top compensation and work-life balance
          </label>
        </div>
      </section>
    </div>
  );
}
