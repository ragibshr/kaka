"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Flame, Trash2, Pencil, Check, Sprout, Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { bn } from "@/lib/data";
import { goalProgress, type GoalProgress } from "@/lib/goals";
import { addDaysYmd } from "@/lib/time-extra";
import { localDate } from "@/lib/time";
import { inputCls } from "@/components/entries/entry-form";

const tz = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Dubai";
  } catch {
    return "Asia/Dubai";
  }
};

const METRICS = [
  { value: "custom", label: "নিজে টিক দেবো" },
  { value: "exercise", label: "ব্যায়াম (চ্যাটে বললে নিজে টিক)" },
  { value: "sleep", label: "ঘুম (ঘণ্টা পূরণ হলে নিজে টিক)" },
];
const WD = ["র", "সো", "ম", "বু", "বৃ", "শু", "শ"];

type Form = { id?: string; title: string; metric: string; times: string; target: string };

export default function GoalsPage() {
  const [goals, setGoals] = useState<GoalProgress[] | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const today = localDate(tz());

  const load = useCallback(async () => {
    setGoals(await goalProgress(createClient(), tz(), 35).catch(() => []));
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    if (!form?.title.trim()) return;
    const row = {
      title: form.title.trim(),
      metric: form.metric,
      times_per_week: Math.min(7, Math.max(1, Number(form.times) || 7)),
      target_value: form.metric === "sleep" && form.target ? Number(form.target) : null,
    };
    const supabase = createClient();
    const { error } = form.id ? await supabase.from("goals").update(row).eq("id", form.id) : await supabase.from("goals").insert(row);
    if (error) return alert("সেভ হয়নি: " + error.message);
    setForm(null);
    void load();
  };

  const toggleDay = async (g: GoalProgress, day: string) => {
    const supabase = createClient();
    if (g.manualDays.has(day)) await supabase.from("goal_checkins").delete().eq("goal_id", g.id).eq("day", day);
    else if (!g.doneDays.has(day)) await supabase.from("goal_checkins").insert({ goal_id: g.id, day });
    else return; // automatic tick from a health entry — edit that entry instead
    void load();
  };

  const remove = async (g: GoalProgress) => {
    if (!confirm(`"${g.title}" লক্ষ্যটা মুছে ফেলবে?`)) return;
    await createClient().from("goals").update({ deleted_at: new Date().toISOString() }).eq("id", g.id);
    void load();
  };

  const toggleActive = async (g: GoalProgress) => {
    await createClient().from("goals").update({ active: !g.active }).eq("id", g.id);
    void load();
  };

  // last 4 weeks (Sun→Sat rows), oldest first
  const ws = addDaysYmd(today, -new Date(`${today}T12:00:00Z`).getUTCDay());
  const weeks = [3, 2, 1, 0].map((k) => Array.from({ length: 7 }, (_, i) => addDaysYmd(ws, -7 * k + i)));

  return (
    <div className="flex-1 overflow-y-auto bg-background pb-24 md:pb-8">
      <header className="px-4 md:px-8 py-4 border-b border-border bg-white/95 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-foreground">লক্ষ্য ও অভ্যাস</h1>
            <p className="text-xs md:text-sm text-muted">ছোট ছোট অভ্যাস, প্রতিদিন একটু একটু</p>
          </div>
          {!form && (
            <button
              onClick={() => setForm({ title: "", metric: "custom", times: "7", target: "" })}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-accent text-white text-xs md:text-sm font-medium rounded-xl !min-h-0"
            >
              <Plus className="w-4 h-4" /> নতুন লক্ষ্য
            </button>
          )}
        </div>
      </header>

      <div className="max-w-3xl mx-auto p-4 md:p-8 space-y-4">
        {form && (
          <section className="bg-white border border-border rounded-xl p-4 shadow-sm space-y-3">
            <input
              placeholder="লক্ষ্য (যেমন: সপ্তাহে ৪ দিন হাঁটা, রোজ ৭ ঘণ্টা ঘুম)"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className={inputCls}
            />
            <select value={form.metric} onChange={(e) => setForm({ ...form, metric: e.target.value })} className={inputCls}>
              {METRICS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 block">
                <span className="text-xs text-muted">সপ্তাহে কত দিন</span>
                <select value={form.times} onChange={(e) => setForm({ ...form, times: e.target.value })} className={inputCls}>
                  {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                    <option key={n} value={n}>
                      {n === 7 ? "প্রতিদিন" : `${bn(n)} দিন`}
                    </option>
                  ))}
                </select>
              </label>
              {form.metric === "sleep" && (
                <label className="space-y-1 block">
                  <span className="text-xs text-muted">কমপক্ষে কত ঘণ্টা ঘুম</span>
                  <input inputMode="decimal" value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })} className={inputCls} />
                </label>
              )}
            </div>
            <div className="flex gap-2">
              <button onClick={save} className="px-4 py-2 rounded-xl bg-accent text-white text-sm font-medium">
                সেভ
              </button>
              <button onClick={() => setForm(null)} className="px-4 py-2 rounded-xl border border-border text-sm">
                বাতিল
              </button>
            </div>
          </section>
        )}

        {goals === null ? (
          <p className="text-center text-sm text-muted py-10">লোড হচ্ছে...</p>
        ) : goals.length === 0 && !form ? (
          <div className="bg-white border border-border rounded-xl p-8 text-center space-y-2">
            <Sprout className="w-10 h-10 text-green-600 mx-auto" />
            <p className="text-sm text-muted">এখনো কোনো লক্ষ্য নেই। একটা ছোট অভ্যাস দিয়ে শুরু করো — Adriana প্রতিদিন খেয়াল রাখবে।</p>
          </div>
        ) : (
          goals.map((g) => (
            <article key={g.id} className={cn("bg-white border border-border rounded-xl p-4 shadow-sm space-y-3", !g.active && "opacity-60")}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold text-foreground">{g.title}</h2>
                  <p className="text-xs text-muted">
                    {g.times_per_week >= 7 ? "প্রতিদিন" : `সপ্তাহে ${bn(g.times_per_week)} দিন`}
                    {g.metric === "exercise" && " · ব্যায়াম লিখলে নিজে টিক"}
                    {g.metric === "sleep" && ` · ${g.target_value ? `${bn(g.target_value)}+ ঘণ্টা ঘুম` : "ঘুম লিখলে"} নিজে টিক`}
                  </p>
                </div>
                <div className="flex items-center">
                  <span className="inline-flex items-center gap-1 text-sm font-bold text-orange-600 mr-1">
                    <Flame className="w-4 h-4" /> {bn(g.streak)}
                    <span className="text-[11px] font-normal text-muted">{g.streakUnit === "day" ? "দিন" : "সপ্তাহ"}</span>
                  </span>
                  <button
                    onClick={() =>
                      setForm({ id: g.id, title: g.title, metric: g.metric, times: String(g.times_per_week), target: g.target_value ? String(g.target_value) : "" })
                    }
                    className="p-1 text-muted !min-h-0 !min-w-0"
                    aria-label="এডিট"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={() => toggleActive(g)} className="p-1 text-muted !min-h-0 !min-w-0" title={g.active ? "থামাও" : "আবার চালু"}>
                    {g.active ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  </button>
                  <button onClick={() => remove(g)} className="p-1 text-muted hover:text-danger !min-h-0 !min-w-0" aria-label="মুছো">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-muted">
                  {WD.map((d) => (
                    <span key={d}>{d}</span>
                  ))}
                </div>
                {weeks.map((week, wi) => (
                  <div key={wi} className="grid grid-cols-7 gap-1">
                    {week.map((day) => {
                      const done = g.doneDays.has(day);
                      const auto = done && !g.manualDays.has(day);
                      const future = day > today;
                      return (
                        <button
                          key={day}
                          disabled={future || !g.active}
                          onClick={() => toggleDay(g, day)}
                          title={auto ? "চ্যাটের তথ্য থেকে নিজে টিক হয়েছে" : day}
                          className={cn(
                            "!min-h-0 !min-w-0 h-8 rounded-md border text-[11px] flex items-center justify-center",
                            done ? (auto ? "bg-green-400 border-green-400 text-white" : "bg-green-600 border-green-600 text-white") : "bg-surface border-border text-muted",
                            day === today && "ring-2 ring-accent/50",
                            future && "opacity-30"
                          )}
                        >
                          {done ? <Check className="w-3.5 h-3.5" /> : bn(Number(day.slice(8)))}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted">
                এই সপ্তাহে {bn(g.thisWeek)}/{bn(g.times_per_week)}
                {g.thisWeek >= g.times_per_week ? " — লক্ষ্য পূরণ! 🎉" : ""}
              </p>
            </article>
          ))
        )}
        <p className="text-[11px] text-muted text-center">হালকা সবুজ = চ্যাটে বলা তথ্য থেকে নিজে টিক · গাঢ় সবুজ = তুমি টিক দিয়েছ</p>
      </div>
    </div>
  );
}
