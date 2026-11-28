import "server-only";
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { SupabaseClient } from "@supabase/supabase-js";
import { generate } from "@/ai/gemini";
import { WEEKLY_REPORT_PROMPT } from "@/ai/prompts";
import { loadEntries, type EntryRow } from "@/lib/data";
import { dayBounds, localDate, localIso } from "@/lib/time";
import { addDays, briefingDay, ensureDigests, middayOf } from "@/lib/daily";
import { logGeneration } from "@/lib/logger";

/** Weeks run Sunday → Saturday. */
function dow(ymd: string): number {
  return new Date(`${ymd}T12:00:00Z`).getUTCDay(); // 0 = Sunday
}
export function weekStartOf(ymd: string): string {
  return addDays(ymd, -dow(ymd));
}
/** Start (Sunday) of the most recent week that has fully ended before `today`. */
export function lastCompleteWeekStart(today: string): string {
  return addDays(weekStartOf(today), -7);
}

function rangeBounds(startYmd: string, endYmd: string, timeZone: string) {
  return {
    from: dayBounds(timeZone, middayOf(startYmd, timeZone)).start,
    to: dayBounds(timeZone, middayOf(endYmd, timeZone)).end,
  };
}

type Money = Record<string, number>;
const addMoney = (m: Money, cur: string, v: number) => {
  if (Number.isFinite(v)) m[cur || "AED"] = Math.round(((m[cur || "AED"] ?? 0) + v) * 100) / 100;
};

export interface WeekStats {
  start: string;
  end: string;
  partial: boolean;
  entryCount: number;
  spend: { total: Money; food: Money; other: Money; byTag: { tag: string; amount: number; currency: string }[]; byDay: Record<string, Money> };
  income: Money;
  work: { days: number; hours: number; punchIns: string[]; avgPunchIn: string | null };
  food: { meals: number; topItems: string[] };
  health: { sleep: string[]; exercise: string[]; drinks: string[]; mood: string[]; symptoms: string[] };
  social: { people: string[]; calls: number; visits: number };
  career: string[];
  debts: { newLent: Money; newBorrowed: Money; settledThisWeek: number; openLent: Money; openBorrowed: Money; openPeople: string[] };
  tasks: { done: string[]; created: number; openOverdue: string[] };
  chatDays: number;
}

function computeStats(
  start: string,
  end: string,
  partial: boolean,
  entries: EntryRow[],
  extra: { openDebts: any[]; settledCount: number; doneTasks: string[]; createdTasks: number; overdue: string[]; chatDays: number },
  timeZone: string
): WeekStats {
  const by = (c: string) => entries.filter((e) => e.category === c).map((e) => ({ e, d: (e.detail ?? {}) as Record<string, any> }));
  const total: Money = {}, food: Money = {}, other: Money = {}, income: Money = {};
  const byDay: Record<string, Money> = {};
  const tags: Record<string, { amount: number; currency: string }> = {};

  for (const { e, d } of by("food")) {
    if (d.cost == null) continue;
    addMoney(total, d.currency, Number(d.cost));
    addMoney(food, d.currency, Number(d.cost));
    addMoney((byDay[localDate(timeZone, new Date(e.occurred_at))] ??= {}), d.currency, Number(d.cost));
  }
  for (const { e, d } of by("finance")) {
    if (d.type === "income") {
      addMoney(income, d.currency, Number(d.amount));
      continue;
    }
    if (d.type !== "expense") continue;
    addMoney(total, d.currency, Number(d.amount));
    addMoney(other, d.currency, Number(d.amount));
    addMoney((byDay[localDate(timeZone, new Date(e.occurred_at))] ??= {}), d.currency, Number(d.amount));
    const tag = String(d.tag || d.note || "অন্যান্য").slice(0, 40);
    tags[tag] = { amount: (tags[tag]?.amount ?? 0) + Number(d.amount), currency: d.currency };
  }

  const work = by("work").map((x) => x.d);
  const punchIns = work.map((w) => w.punch_in).filter(Boolean).map((t: string) => t.slice(0, 5));
  const avgMin = punchIns.length
    ? Math.round(punchIns.reduce((s: number, t: string) => s + Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)), 0) / punchIns.length)
    : null;
  const hours = work.reduce((s, w) => {
    if (w.hours) return s + Number(w.hours);
    if (w.punch_in && w.punch_out) {
      const [a, b] = [w.punch_in, w.punch_out].map((t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)));
      return s + ((b - a + 1440) % 1440) / 60;
    }
    return s;
  }, 0);

  const health = by("health").map((x) => x.d);
  const hk = (k: string) => health.filter((h) => h.kind === k).map((h) => String(h.value)).slice(0, 10);
  const social = by("social").map((x) => x.d);
  const meals = by("food").map((x) => x.d);
  const itemCount: Record<string, number> = {};
  for (const m of meals) if (m.description) itemCount[m.description] = (itemCount[m.description] ?? 0) + 1;

  const newLent: Money = {}, newBorrowed: Money = {}, openLent: Money = {}, openBorrowed: Money = {};
  for (const { d } of by("debt")) addMoney(d.direction === "lent" ? newLent : newBorrowed, d.currency, Number(d.amount));
  for (const d of extra.openDebts) addMoney(d.direction === "lent" ? openLent : openBorrowed, d.currency, Number(d.amount));

  return {
    start,
    end,
    partial,
    entryCount: entries.length,
    spend: {
      total,
      food,
      other,
      byTag: Object.entries(tags)
        .map(([tag, v]) => ({ tag, ...v }))
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 6),
      byDay,
    },
    income,
    work: {
      days: new Set(work.map((w) => w.work_date)).size,
      hours: Math.round(hours * 10) / 10,
      punchIns,
      avgPunchIn: avgMin == null ? null : `${String(Math.floor(avgMin / 60)).padStart(2, "0")}:${String(avgMin % 60).padStart(2, "0")}`,
    },
    food: {
      meals: meals.length,
      topItems: Object.entries(itemCount).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k),
    },
    health: { sleep: hk("sleep"), exercise: hk("exercise"), drinks: hk("drink"), mood: hk("mood"), symptoms: hk("symptom") },
    social: {
      people: [...new Set(social.map((s) => String(s.person)))],
      calls: social.filter((s) => s.channel === "call").length,
      visits: social.filter((s) => s.channel === "visit").length,
    },
    career: by("career").map((x) => `${x.d.kind}: ${x.d.title}${x.d.org ? ` (${x.d.org})` : ""}${x.d.status ? ` — ${x.d.status}` : ""}`),
    debts: {
      newLent,
      newBorrowed,
      settledThisWeek: extra.settledCount,
      openLent,
      openBorrowed,
      openPeople: [...new Set(extra.openDebts.map((d) => String(d.counterparty)))],
    },
    tasks: { done: extra.doneTasks, created: extra.createdTasks, openOverdue: extra.overdue },
    chatDays: extra.chatDays,
  };
}

const fmtMoney = (m: Money) => {
  const parts = Object.entries(m).filter(([, v]) => v).map(([c, v]) => `${Math.round(v * 100) / 100} ${c}`);
  return parts.length ? parts.join(" + ") : "0";
};

/** Plain fact lines for the model — easier to read correctly than raw JSON. */
export function statsToText(s: WeekStats, p: WeekStats): string {
  const L: string[] = [];
  const diff = (a: Money, b: Money) =>
    Object.keys({ ...a, ...b })
      .map((c) => {
        const d = Math.round(((a[c] ?? 0) - (b[c] ?? 0)) * 100) / 100;
        return d === 0 ? `same (${c})` : `${d > 0 ? "up" : "down"} ${Math.abs(d)} ${c}`;
      })
      .join(", ") || "no spending either week";
  L.push(`Days with chat: ${s.chatDays}. Items logged: ${s.entryCount}.`);
  L.push(`Total spent: ${fmtMoney(s.spend.total)} (food ${fmtMoney(s.spend.food)}, other ${fmtMoney(s.spend.other)}).`);
  L.push(`Last week total spent: ${fmtMoney(p.spend.total)} → change: ${diff(s.spend.total, p.spend.total)}.`);
  if (s.spend.byTag.length) L.push(`Biggest non-food expenses: ${s.spend.byTag.map((t) => `${t.tag} ${t.amount} ${t.currency}`).join("; ")}.`);
  const days = Object.entries(s.spend.byDay).sort((a, b) => b[0].localeCompare(a[0]));
  if (days.length) L.push(`Spend by day: ${days.map(([d, m]) => `${d}: ${fmtMoney(m)}`).join("; ")}.`);
  if (Object.keys(s.income).length) L.push(`Income received: ${fmtMoney(s.income)}.`);
  L.push(
    s.work.days
      ? `Work: ${s.work.days} days, ${s.work.hours} hours, average punch-in ${s.work.avgPunchIn ?? "unknown"} (punch-ins: ${s.work.punchIns.join(", ")}). Last week: ${p.work.days} days, average punch-in ${p.work.avgPunchIn ?? "unknown"}.`
      : "Work: nothing logged."
  );
  L.push(`Meals logged: ${s.food.meals}${s.food.topItems.length ? ` (most eaten: ${s.food.topItems.join(", ")})` : ""}. Last week: ${p.food.meals}.`);
  const h = s.health;
  const hl = [
    h.sleep.length && `sleep: ${h.sleep.join(", ")}`,
    h.exercise.length && `exercise: ${h.exercise.join(", ")}`,
    h.drinks.length && `drinks: ${h.drinks.join(", ")}`,
    h.mood.length && `mood: ${h.mood.join(", ")}`,
    h.symptoms.length && `symptoms: ${h.symptoms.join(", ")}`,
  ].filter(Boolean);
  L.push(`Health: ${hl.length ? hl.join("; ") : "nothing logged"}.`);
  L.push(
    s.social.people.length
      ? `People contacted: ${s.social.people.join(", ")} (${s.social.calls} calls, ${s.social.visits} visits).`
      : "People contacted: none logged."
  );
  L.push(
    `Debts — NEW this week: lent ${fmtMoney(s.debts.newLent)}, borrowed ${fmtMoney(s.debts.newBorrowed)}; settled this week: ${s.debts.settledThisWeek}. ` +
      `Still open now (all time): others owe him ${fmtMoney(s.debts.openLent)}, he owes ${fmtMoney(s.debts.openBorrowed)}; people: ${s.debts.openPeople.join(", ") || "none"}.`
  );
  L.push(`Career: ${s.career.length ? s.career.join("; ") : "nothing logged"}.`);
  L.push(
    `Tasks finished this week: ${s.tasks.done.length ? s.tasks.done.join("; ") : "none"} (last week ${p.tasks.done.length}). New tasks added: ${s.tasks.created}. Overdue and still open: ${s.tasks.openOverdue.join("; ") || "none"}.`
  );
  return L.join("\n");
}

export async function gatherWeek(supabase: SupabaseClient, timeZone: string, start: string, end: string, partial: boolean) {
  const { from, to } = rangeBounds(start, end, timeZone);
  const today = localDate(timeZone);
  const [entries, openDebts, settled, done, created, overdue, msgs, digests] = await Promise.all([
    loadEntries(supabase, { from, to, limit: 2000 }),
    supabase.from("debts").select("counterparty, direction, amount, currency").is("deleted_at", null).eq("status", "open"),
    supabase.from("debts").select("id", { count: "exact", head: true }).is("deleted_at", null).eq("status", "settled").gte("updated_at", from).lt("updated_at", to),
    supabase.from("tasks").select("title").is("deleted_at", null).eq("status", "done").gte("done_at", from).lt("done_at", to),
    supabase.from("tasks").select("id", { count: "exact", head: true }).is("deleted_at", null).gte("created_at", from).lt("created_at", to),
    supabase.from("tasks").select("title, due_date").is("deleted_at", null).eq("status", "open").lt("due_date", today),
    supabase.from("messages").select("created_at").is("deleted_at", null).eq("role", "user").gte("created_at", from).lt("created_at", to).limit(2000),
    supabase.from("daily_notes").select("day, digest").gte("day", start).lte("day", end).not("digest", "is", null).order("day"),
  ]);
  const stats = computeStats(
    start,
    end,
    partial,
    entries.filter((e) => e.category !== "task"),
    {
      openDebts: openDebts.data ?? [],
      settledCount: settled.count ?? 0,
      doneTasks: (done.data ?? []).map((t) => t.title),
      createdTasks: created.count ?? 0,
      overdue: (overdue.data ?? []).map((t) => `${t.title} (${t.due_date})`),
      chatDays: new Set((msgs.data ?? []).map((m) => localDate(timeZone, new Date(m.created_at)))).size,
    },
    timeZone
  );
  return { stats, digests: (digests.data ?? []).map((d) => `${d.day}: ${d.digest}`) };
}

/** Numbers in the report that do not appear anywhere in the input facts (Bengali digits included). */
export function unknownNumbers(report: string, facts: string): string[] {
  const toAscii = (t: string) => t.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
  const nums = (t: string) => (toAscii(t).match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  const known = new Set(nums(facts));
  // small counts ("2–3 suggestions", "1 call") are fine without a source
  return [...new Set(nums(report))].filter((n) => n > 10 && !known.has(n)).map(String);
}

export interface WeeklyReport {
  id: string;
  period_start: string;
  content: string;
  data: WeekStats;
  created_at: string;
}

/**
 * Write (or rewrite) the report for the week starting `start` (a Sunday).
 * partial = the week is still running ("so far" report from the reports page).
 */
export async function writeWeeklyReport(
  supabase: SupabaseClient,
  userId: string,
  timeZone: string,
  start: string,
  partial: boolean
): Promise<WeeklyReport | null> {
  const today = briefingDay(timeZone);
  const end = partial ? addDays(today, 0) : addDays(start, 6);

  // make sure every finished day of the week has its digest
  await ensureDigests(supabase, userId, timeZone, addDays(end, 1) < today ? addDays(end, 1) : today);

  const [{ stats, digests }, prev] = await Promise.all([
    gatherWeek(supabase, timeZone, start, end, partial),
    gatherWeek(supabase, timeZone, addDays(start, -7), addDays(start, -1), false).then((r) => r.stats),
  ]);
  if (stats.entryCount === 0 && stats.chatDays === 0 && stats.tasks.done.length === 0) return null;

  const input =
    `CURRENT_TIME: ${localIso(timeZone)}\n` +
    `WEEK: ${start} (Sunday) to ${end}${partial ? " — WEEK STILL IN PROGRESS, this is a so-far report" : ""}\n\n` +
    `THIS_WEEK_FACTS:\n${statsToText(stats, prev)}\n\n` +
    `DAILY_SUMMARIES:\n${digests.join("\n") || "(none)"}`;

  // Write the report; if it contains a number that is not in the facts (a typo like
  // 5000 for 500), ask again — up to 3 tries, keeping the best one.
  let best: { text: string; bad: string[] } | null = null;
  let r = null as Awaited<ReturnType<typeof generate>> | null;
  for (let attempt = 0; attempt < 3; attempt++) {
    r = await generate({
      system: WEEKLY_REPORT_PROMPT,
      messages: [{ role: "user", content: input }],
      temperature: attempt === 0 ? 0.5 : 0.2,
      maxOutputTokens: 1800,
    });
    await logGeneration(supabase, "weekly_report", r);
    const bad = unknownNumbers(r.text, input);
    if (!best || bad.length < best.bad.length) best = { text: r.text, bad };
    if (bad.length === 0) break;
  }

  const row = {
    user_id: userId,
    period: "week",
    period_start: start,
    content: best!.text.trim(),
    data: stats as unknown as Record<string, unknown>,
  };
  // one report per week: replace an older version (e.g. a so-far report)
  await supabase.from("insights").update({ deleted_at: new Date().toISOString() }).eq("period", "week").eq("period_start", start).is("deleted_at", null);
  const { data, error } = await supabase.from("insights").insert(row).select("id, period_start, content, data, created_at").single();
  if (error) throw error;
  return data as WeeklyReport;
}

/**
 * Called when the app opens: if the last finished week has no final report yet, write it.
 * Returns the report only when it was created just now (so the chat can announce it).
 */
export async function ensureLastWeekReport(
  supabase: SupabaseClient,
  userId: string,
  timeZone: string
): Promise<WeeklyReport | null> {
  const start = lastCompleteWeekStart(briefingDay(timeZone));
  const { data: existing } = await supabase
    .from("insights")
    .select("id, data")
    .eq("period", "week")
    .eq("period_start", start)
    .is("deleted_at", null)
    .maybeSingle();
  if (existing && !(existing.data as any)?.partial) return null;
  return writeWeeklyReport(supabase, userId, timeZone, start, false);
}
