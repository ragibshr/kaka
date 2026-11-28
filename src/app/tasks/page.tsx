"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, Check, Flag, CalendarDays, Clock, RotateCcw, Loader2, Pencil, Bell, X } from "lucide-react";
import { getSettings, DEFAULT_SETTINGS, type UserSettings } from "@/lib/settings";
import { autoRemindAt } from "@/lib/reminders";
import { toLocalInput, fromLocalInput } from "@/lib/forms";
import { inputCls } from "@/components/entries/entry-form";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { bn } from "@/lib/data";

interface Task {
  id: string;
  title: string;
  notes: string | null;
  due_date: string | null;
  due_time: string | null;
  priority: "high" | "normal" | "low";
  status: "open" | "done";
  done_at: string | null;
  created_at: string;
  remind_at: string | null;
  reminded_at: string | null;
}

const COLS = "id, title, notes, due_date, due_time, priority, status, done_at, created_at, remind_at, reminded_at";

function tzNow() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Dubai";
  } catch {
    return "Asia/Dubai";
  }
}

function remindText(iso: string) {
  return new Date(iso).toLocaleString("bn-BD", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** Edit sheet for one task: title, notes, date, time, priority and reminder. */
function TaskEdit({
  task,
  settings,
  onClose,
  onSaved,
}: {
  task: Task;
  settings: UserSettings;
  onClose: () => void;
  onSaved: (t: Task) => void;
}) {
  const tz = tzNow();
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes ?? "");
  const [dueDate, setDueDate] = useState(task.due_date ?? "");
  const [dueTime, setDueTime] = useState(task.due_time?.slice(0, 5) ?? "");
  const [priority, setPriority] = useState(task.priority);
  const [mode, setMode] = useState<"auto" | "custom" | "off">(task.remind_at ? "custom" : "off");
  const [custom, setCustom] = useState(task.remind_at ? toLocalInput(task.remind_at, tz) : toLocalInput(new Date(Date.now() + 3600000).toISOString(), tz));
  const [saving, setSaving] = useState(false);

  const autoPreview = autoRemindAt(
    { due_date: dueDate || null, due_time: dueDate && dueTime ? dueTime : null },
    { timeZone: tz, reminderTime: settings.reminder_time, minutesBefore: settings.reminder_minutes_before }
  );

  const save = async () => {
    if (!title.trim()) return;
    setSaving(true);
    const remind_at =
      mode === "off" ? null : mode === "custom" ? fromLocalInput(custom, tz) : autoPreview;
    const patch = {
      title: title.trim(),
      notes: notes.trim() || null,
      due_date: dueDate || null,
      due_time: dueDate && dueTime ? dueTime : null,
      priority,
      remind_at,
      reminded_at: remind_at === task.remind_at ? task.reminded_at : null,
    };
    const { error } = await createClient().from("tasks").update(patch).eq("id", task.id);
    setSaving(false);
    if (error) return alert("সেভ করা গেল না, আবার চেষ্টা করো।");
    onSaved({ ...task, ...patch });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/40" onClick={onClose}>
      <div className="w-full md:max-w-lg max-h-[92vh] overflow-y-auto bg-white rounded-t-2xl md:rounded-2xl p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">টাস্ক এডিট</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg text-muted !min-h-0 !min-w-0" aria-label="বন্ধ">
            <X className="w-5 h-5" />
          </button>
        </div>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">কাজ</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">নোট</span>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted">তারিখ</span>
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={inputCls} />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted">সময়</span>
            <input type="time" value={dueTime} disabled={!dueDate} onChange={(e) => setDueTime(e.target.value)} className={inputCls} />
          </label>
        </div>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">গুরুত্ব</span>
          <select value={priority} onChange={(e) => setPriority(e.target.value as Task["priority"])} className={inputCls}>
            <option value="high">জরুরি</option>
            <option value="normal">সাধারণ</option>
            <option value="low">পরে হলেও চলবে</option>
          </select>
        </label>
        <div className="space-y-1">
          <span className="text-xs font-medium text-muted">রিমাইন্ডার</span>
          <div className="flex gap-2">
            {(
              [
                ["auto", "নিজে থেকে"],
                ["custom", "সময় দিয়ে"],
                ["off", "বন্ধ"],
              ] as const
            ).map(([k, l]) => (
              <button
                key={k}
                type="button"
                onClick={() => setMode(k)}
                className={cn(
                  "flex-1 !min-h-0 px-2 py-1.5 rounded-lg text-xs border",
                  mode === k ? "bg-accent text-white border-accent" : "border-border text-muted"
                )}
              >
                {l}
              </button>
            ))}
          </div>
          {mode === "custom" && (
            <input type="datetime-local" value={custom} onChange={(e) => setCustom(e.target.value)} className={inputCls} />
          )}
          {mode === "auto" && (
            <p className="text-xs text-muted">
              {autoPreview ? `মনে করাবো: ${remindText(autoPreview)}` : "এই সময় পেরিয়ে গেছে — রিমাইন্ডার হবে না।"}
            </p>
          )}
        </div>
        <button
          onClick={save}
          disabled={saving || !title.trim()}
          className="w-full px-4 py-2.5 rounded-xl bg-accent text-white font-medium text-sm disabled:opacity-60"
        >
          {saving ? "সেভ হচ্ছে..." : "সেভ করো"}
        </button>
      </div>
    </div>
  );
}

type Tab = "today" | "upcoming" | "someday" | "done";

const TABS: { key: Tab; label: string }[] = [
  { key: "today", label: "আজ" },
  { key: "upcoming", label: "আসছে" },
  { key: "someday", label: "তারিখ ছাড়া" },
  { key: "done", label: "শেষ হয়েছে" },
];

/** YYYY-MM-DD in the device's own timezone */
function localDay(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function dueLabel(t: Task, today: string): { text: string; overdue: boolean } | null {
  if (!t.due_date) return null;
  const time = t.due_time ? ` · ${bn(t.due_time.slice(0, 5))}` : "";
  if (t.due_date < today && t.status === "open") {
    return { text: `মেয়াদ পেরিয়েছে (${new Date(t.due_date).toLocaleDateString("bn-BD", { day: "numeric", month: "short" })})${time}`, overdue: true };
  }
  if (t.due_date === today) return { text: `আজ${time}`, overdue: false };
  if (t.due_date === localDay(1)) return { text: `আগামীকাল${time}`, overdue: false };
  return {
    text: new Date(t.due_date).toLocaleDateString("bn-BD", { weekday: "short", day: "numeric", month: "short" }) + time,
    overdue: false,
  };
}

const PRIORITY_ORDER = { high: 0, normal: 1, low: 2 };

export default function TasksPage() {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [tab, setTab] = useState<Tab>("today");
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const today = localDay();

  useEffect(() => {
    getSettings(createClient()).then(setSettings).catch(() => {});
  }, []);

  const load = async () => {
    const { data } = await createClient()
      .from("tasks")
      .select(COLS)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(500);
    setTasks((data ?? []) as Task[]);
  };

  useEffect(() => {
    void load();
  }, []);

  const groups = useMemo(() => {
    const open = (tasks ?? []).filter((t) => t.status === "open");
    const sortOpen = (a: Task, b: Task) =>
      (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") ||
      PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] ||
      (a.due_time ?? "99").localeCompare(b.due_time ?? "99");
    return {
      // overdue tasks stay on "today" until they are done
      today: open.filter((t) => t.due_date && t.due_date <= today).sort(sortOpen),
      upcoming: open.filter((t) => t.due_date && t.due_date > today).sort(sortOpen),
      someday: open.filter((t) => !t.due_date).sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]),
      done: (tasks ?? [])
        .filter((t) => t.status === "done")
        .sort((a, b) => (b.done_at ?? "").localeCompare(a.done_at ?? ""))
        .slice(0, 50),
    } as Record<Tab, Task[]>;
  }, [tasks, today]);

  const update = async (id: string, patch: Partial<Task> & { deleted_at?: string }) => {
    const prev = tasks;
    setTasks((ts) => (ts ?? []).map((t) => (t.id === id ? { ...t, ...patch } : t)));
    const { error } = await createClient().from("tasks").update(patch).eq("id", id);
    if (error) {
      setTasks(prev);
      alert("সেভ করা গেল না, আবার চেষ্টা করো।");
    }
  };

  const toggleDone = (t: Task) =>
    update(t.id, t.status === "open" ? { status: "done", done_at: new Date().toISOString() } : { status: "open", done_at: null });

  const remove = async (t: Task) => {
    if (!confirm(`"${t.title}" মুছে ফেলবে?`)) return;
    const { error } = await createClient().from("tasks").update({ deleted_at: new Date().toISOString() }).eq("id", t.id);
    if (error) return alert("মুছতে পারলাম না, আবার চেষ্টা করো।");
    setTasks((ts) => (ts ?? []).filter((x) => x.id !== t.id));
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    const { data, error } = await createClient()
      .from("tasks")
      .insert({
        title: title.trim(),
        due_date: dueDate || null,
        priority: urgent ? "high" : "normal",
        remind_at: dueDate
          ? autoRemindAt(
              { due_date: dueDate, due_time: null },
              { timeZone: tzNow(), reminderTime: settings.reminder_time, minutesBefore: settings.reminder_minutes_before }
            )
          : null,
      })
      .select(COLS)
      .single();
    setSaving(false);
    if (error || !data) return alert("সেভ করা গেল না, আবার চেষ্টা করো।");
    setTasks((ts) => [data as Task, ...(ts ?? [])]);
    setTitle("");
    setUrgent(false);
    // jump to the tab where the new task lives
    setTab(!data.due_date ? "someday" : data.due_date <= today ? "today" : "upcoming");
  };

  const list = groups[tab];

  return (
    <div className="flex-1 overflow-y-auto bg-background pb-24 md:pb-8">
      <header className="px-4 md:px-8 py-4 border-b border-border bg-white/95 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-3xl mx-auto">
          <h1 className="text-xl md:text-2xl font-bold text-foreground">টাস্ক</h1>
          <p className="text-xs md:text-sm text-muted">
            করণীয় কাজ — এখানে যোগ করো, বা চ্যাটে বলো ("কাল ব্যাংকে যেতে হবে")
          </p>
        </div>
      </header>

      <div className="max-w-3xl mx-auto p-4 md:p-8 space-y-5">
        {/* Add form */}
        <form onSubmit={add} className="bg-white border border-border rounded-xl p-3 shadow-sm space-y-2">
          <div className="flex gap-2">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="নতুন কাজ লেখো..."
              className="flex-1 min-w-0 rounded-lg border border-border bg-surface px-3 py-2.5 text-[16px] focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
            />
            <button
              type="submit"
              disabled={!title.trim() || saving}
              className="shrink-0 inline-flex items-center gap-1.5 px-4 rounded-lg bg-accent text-white font-medium text-sm disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              যোগ
            </button>
          </div>
          <div className="flex items-center gap-2 flex-wrap text-xs">
            <label className="inline-flex items-center gap-1.5 text-muted">
              <CalendarDays className="w-4 h-4" />
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="rounded-md border border-border bg-surface px-2 py-1 text-foreground"
              />
            </label>
            {[
              { label: "আজ", v: localDay() },
              { label: "কাল", v: localDay(1) },
              { label: "তারিখ নেই", v: "" },
            ].map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => setDueDate(q.v)}
                className={cn(
                  "!min-h-0 !min-w-0 px-2.5 py-1 rounded-full border",
                  dueDate === q.v ? "bg-accent text-white border-accent" : "border-border text-muted hover:text-foreground"
                )}
              >
                {q.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setUrgent((u) => !u)}
              className={cn(
                "!min-h-0 !min-w-0 ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-full border",
                urgent ? "bg-red-600 text-white border-red-600" : "border-border text-muted hover:text-foreground"
              )}
            >
              <Flag className="w-3.5 h-3.5" /> জরুরি
            </button>
          </div>
        </form>

        {/* Tabs */}
        <div className="flex p-1 bg-surface rounded-xl border border-border">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                "flex-1 px-2 py-2 text-xs md:text-sm font-semibold rounded-lg",
                tab === t.key ? "bg-white text-accent shadow-sm" : "text-muted hover:text-foreground"
              )}
            >
              {t.label}
              {t.key !== "done" && groups[t.key].length > 0 && (
                <span className="ml-1 text-[11px]">({bn(groups[t.key].length)})</span>
              )}
            </button>
          ))}
        </div>

        {/* List */}
        {tasks === null ? (
          <p className="text-center text-sm text-muted py-10">লোড হচ্ছে...</p>
        ) : list.length === 0 ? (
          <p className="text-center text-sm text-muted py-10">
            {tab === "today"
              ? "আজকের জন্য কোনো কাজ বাকি নেই 🎉"
              : tab === "done"
                ? "এখনো কোনো কাজ শেষ হয়নি।"
                : "এখানে কিছু নেই।"}
          </p>
        ) : (
          <ul className="space-y-2">
            {list.map((t) => {
              const due = dueLabel(t, today);
              const done = t.status === "done";
              return (
                <li
                  key={t.id}
                  className={cn(
                    "bg-white border rounded-xl p-3 flex items-start gap-3 shadow-sm",
                    t.priority === "high" && !done ? "border-red-300" : "border-border"
                  )}
                >
                  <button
                    onClick={() => toggleDone(t)}
                    title={done ? "আবার খোলো" : "শেষ হয়েছে"}
                    className={cn(
                      "!min-h-0 !min-w-0 mt-0.5 w-6 h-6 shrink-0 rounded-md border-2 flex items-center justify-center",
                      done ? "bg-success border-success text-white" : "border-muted hover:border-accent"
                    )}
                  >
                    {done && <Check className="w-4 h-4" />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <p className={cn("text-[15px] text-foreground break-words", done && "line-through text-muted")}>
                      {t.title}
                    </p>
                    {t.notes && <p className="text-xs text-muted mt-0.5">{t.notes}</p>}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs">
                      {t.priority === "high" && !done && (
                        <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                          <Flag className="w-3 h-3" /> জরুরি
                        </span>
                      )}
                      {due && (
                        <span className={cn("inline-flex items-center gap-1", due.overdue ? "font-semibold text-red-700" : "text-muted")}>
                          <Clock className="w-3 h-3" /> {due.text}
                        </span>
                      )}
                      {!done && t.remind_at && (
                        <span className={cn("inline-flex items-center gap-1", t.reminded_at ? "text-muted/60" : "text-accent")}>
                          <Bell className="w-3 h-3" /> {remindText(t.remind_at)}
                        </span>
                      )}
                      {done && t.done_at && (
                        <span className="text-muted">
                          শেষ: {new Date(t.done_at).toLocaleDateString("bn-BD", { day: "numeric", month: "short" })}
                        </span>
                      )}
                    </div>
                  </div>
                  {done ? (
                    <button onClick={() => toggleDone(t)} title="আবার খোলো" className="p-1.5 rounded-lg text-muted hover:text-foreground">
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  ) : (
                    <div className="flex items-center">
                      <button onClick={() => setEditing(t)} title="এডিট" className="p-1.5 rounded-lg text-muted hover:text-accent !min-h-0 !min-w-0">
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button onClick={() => remove(t)} title="মুছে ফেলো" className="p-1.5 rounded-lg text-muted hover:text-danger hover:bg-red-50 !min-h-0 !min-w-0">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {editing && (
        <TaskEdit
          task={editing}
          settings={settings}
          onClose={() => setEditing(null)}
          onSaved={(t) => {
            setTasks((ts) => (ts ?? []).map((x) => (x.id === t.id ? t : x)));
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}
