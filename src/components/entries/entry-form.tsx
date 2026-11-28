"use client";

import { useEffect, useMemo, useState } from "react";
import { X, Save } from "lucide-react";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import {
  DEFAULTS,
  FORM_LABEL,
  fieldsFor,
  createManualEntry,
  updateEntry,
  valuesFromEntry,
  toLocalInput,
  fromLocalInput,
  type FormCategory,
} from "@/lib/forms";
import type { EntryRow } from "@/lib/data";

const ADDABLE: FormCategory[] = ["finance", "food", "work", "debt", "health", "social", "note"];

function browserTz() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Dubai";
  } catch {
    return "Asia/Dubai";
  }
}

export const inputCls =
  "w-full rounded-xl border border-border bg-white px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent";

/**
 * Bottom-sheet form. Without `entry` it adds a new entry (category picker on top);
 * with `entry` it edits that entry.
 */
export function EntryForm({
  entry,
  initialCategory = "finance",
  onClose,
  onSaved,
}: {
  entry?: EntryRow | null;
  initialCategory?: FormCategory;
  onClose: () => void;
  onSaved: () => void;
}) {
  const tz = browserTz();
  const editCat = entry ? ((entry.category === "career" ? "note" : entry.category) as FormCategory) : null;
  const [category, setCategory] = useState<FormCategory>(editCat ?? initialCategory);
  const [values, setValues] = useState<Record<string, string>>(() =>
    entry ? valuesFromEntry(editCat!, entry.detail, entry.data ?? {}) : { ...DEFAULTS[initialCategory] }
  );
  const [when, setWhen] = useState(() => toLocalInput(entry?.occurred_at ?? new Date().toISOString(), tz));
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    createClient()
      .from("projects")
      .select("id, name")
      .is("deleted_at", null)
      .eq("status", "active")
      .order("created_at")
      .then(({ data }) => setProjects(data ?? []));
  }, []);

  useEffect(() => {
    if (!entry && category === "work" && !values.work_date) {
      setValues((v) => ({ ...v, work_date: when.slice(0, 10) }));
    }
  }, [category, entry, values.work_date, when]);

  const fields = useMemo(() => fieldsFor(category, projects), [category, projects]);

  const pick = (c: FormCategory) => {
    setCategory(c);
    setValues({ ...DEFAULTS[c], ...(c === "work" ? { work_date: when.slice(0, 10) } : {}) });
    setError(null);
  };

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      const supabase = createClient();
      const occurredAt = fromLocalInput(when, tz);
      if (entry) await updateEntry(supabase, entry, values, occurredAt, projects);
      else await createManualEntry(supabase, category, values, occurredAt, projects);
      if (category === "finance" || category === "food") {
        void fetch("/api/budget/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ timeZone: tz }),
        }).catch(() => {});
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "সেভ হয়নি");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/40" onClick={onClose}>
      <div
        className="w-full md:max-w-lg max-h-[92vh] overflow-y-auto bg-white rounded-t-2xl md:rounded-2xl shadow-xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-foreground">{entry ? "এন্ট্রি এডিট" : "নতুন এন্ট্রি"}</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg text-muted hover:bg-surface !min-h-0 !min-w-0" aria-label="বন্ধ">
            <X className="w-5 h-5" />
          </button>
        </div>

        {!entry && (
          <div className="flex flex-wrap gap-2">
            {ADDABLE.map((c) => (
              <button
                key={c}
                onClick={() => pick(c)}
                className={cn(
                  "px-3 py-1.5 rounded-xl text-xs font-medium border !min-h-0",
                  category === c ? "bg-accent text-white border-accent" : "bg-surface text-muted border-border"
                )}
              >
                {FORM_LABEL[c]}
              </button>
            ))}
          </div>
        )}

        <div className="space-y-3">
          {category !== "work" && (
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted">কখন</span>
              <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={inputCls} />
            </label>
          )}
          {fields
            .filter((f) => !f.showIf || f.showIf.in.includes(values[f.showIf.key] ?? ""))
            .map((f) => (
              <label key={f.key} className="block space-y-1">
                <span className="text-xs font-medium text-muted">
                  {f.label}
                  {f.required && <span className="text-danger"> *</span>}
                </span>
                {f.type === "select" ? (
                  <select
                    value={values[f.key] ?? ""}
                    onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                    className={inputCls}
                  >
                    {f.options!.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : f.type === "textarea" ? (
                  <textarea
                    rows={4}
                    value={values[f.key] ?? ""}
                    onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                    className={inputCls}
                  />
                ) : (
                  <input
                    type={f.type === "number" ? "text" : f.type}
                    inputMode={f.type === "number" ? "decimal" : undefined}
                    placeholder={f.placeholder}
                    value={values[f.key] ?? ""}
                    onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                    className={inputCls}
                  />
                )}
              </label>
            ))}
        </div>

        {error && <p className="text-xs text-danger bg-red-50 border border-red-200 rounded-lg p-2">{error}</p>}

        <button
          onClick={submit}
          disabled={saving}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-accent text-white font-medium text-sm disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          {saving ? "সেভ হচ্ছে..." : "সেভ করো"}
        </button>
      </div>
    </div>
  );
}
