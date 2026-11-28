import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { generate } from "@/ai/gemini";
import { MONTHLY_REPORT_PROMPT } from "@/ai/prompts";
import { gatherWeek, statsToText, unknownNumbers } from "@/lib/weekly";
import { addDays, briefingDay, ensureDigests } from "@/lib/daily";
import { budgetStatus, monthBounds, monthSpend, shiftMonth } from "@/lib/budget";
import { SPEND_BN } from "@/lib/forms";
import { localIso } from "@/lib/time";
import { logGeneration } from "@/lib/logger";

const lastDay = (ym: string) => addDays(`${shiftMonth(ym, 1)}-01`, -1);

async function extraFacts(supabase: SupabaseClient, ym: string, timeZone: string) {
  const [spend, budgets, projects, goals, checkins] = await Promise.all([
    monthSpend(supabase, ym, timeZone),
    budgetStatus(supabase, ym, timeZone),
    supabase.from("projects").select("id, name, budget, currency").is("deleted_at", null),
    supabase.from("goals").select("id, title, times_per_week").is("deleted_at", null).eq("active", true),
    supabase.from("goal_checkins").select("goal_id, day").gte("day", `${ym}-01`).lte("day", lastDay(ym)),
  ]);
  const L: string[] = [];
  const cats = Object.entries(spend.byCat)
    .map(([c, m]) => `${SPEND_BN[c] ?? c}: ${Object.entries(m).map(([cur, v]) => `${v} ${cur}`).join(" + ")}`)
    .join("; ");
  L.push(`Spending by category: ${cats || "none"}.`);

  L.push(
    budgets.length
      ? `BUDGETS: ${budgets.map((b) => `${b.label} ${b.spent} of ${b.monthly_limit} ${b.currency} (${b.pct}%)`).join("; ")}.`
      : "BUDGETS: none set."
  );

  const sent = spend.finance.filter((r) => r.type === "remittance");
  if (sent.length) {
    const aed = sent.reduce((s, r) => s + Number(r.amount), 0);
    const bdt = sent.reduce((s, r) => s + Number(r.amount_bdt ?? 0), 0);
    const rates = sent.map((r) => Number(r.rate)).filter((x) => x > 0);
    L.push(
      `SENT_HOME: ${sent.length} times, total ${Math.round(aed * 100) / 100} ${sent[0].currency}` +
        (bdt ? `, arrived ${Math.round(bdt)} BDT` : "") +
        (rates.length ? `, rate ${rates.join(", ")}` : "") +
        "."
    );
  } else L.push("SENT_HOME: nothing this month.");

  const projRows = projects.data ?? [];
  if (projRows.length) {
    const { data: allProj } = await supabase
      .from("finance_logs")
      .select("project_id, amount, currency, occurred_at")
      .is("deleted_at", null)
      .not("project_id", "is", null);
    const { from, to } = monthBounds(ym, timeZone);
    L.push(
      "PROJECTS: " +
        projRows
          .map((p) => {
            const rows = (allProj ?? []).filter((r) => r.project_id === p.id);
            const month = rows.filter((r) => r.occurred_at >= from && r.occurred_at < to).reduce((s, r) => s + Number(r.amount), 0);
            const total = rows.reduce((s, r) => s + Number(r.amount), 0);
            return `${p.name}: this month ${Math.round(month * 100) / 100} ${p.currency}, total ${Math.round(total * 100) / 100}${p.budget ? ` of budget ${p.budget}` : ""} ${p.currency}`;
          })
          .join("; ") +
        "."
    );
  }

  const g = goals.data ?? [];
  if (g.length) {
    const weeks = Math.round(((Date.parse(lastDay(ym)) - Date.parse(`${ym}-01`)) / 86400000 + 1) / 7 * 10) / 10;
    L.push(
      "GOALS: " +
        g
          .map((x) => {
            const n = (checkins.data ?? []).filter((c) => c.goal_id === x.id).length;
            return `${x.title}: done ${n} days (target ${x.times_per_week} per week ≈ ${Math.round(x.times_per_week * weeks)} this month)`;
          })
          .join("; ") +
        "."
    );
  }
  return L.join("\n");
}

export interface MonthlyReport {
  id: string;
  period_start: string;
  content: string;
  created_at: string;
}

export async function writeMonthlyReport(
  supabase: SupabaseClient,
  userId: string,
  timeZone: string,
  ym: string
): Promise<MonthlyReport | null> {
  const start = `${ym}-01`;
  const today = briefingDay(timeZone);
  const end = lastDay(ym) < today ? lastDay(ym) : today;
  const partial = lastDay(ym) >= today;
  await ensureDigests(supabase, userId, timeZone, addDays(end, 1) < today ? addDays(end, 1) : today);

  const prevYm = shiftMonth(ym, -1);
  const [{ stats }, prev, extra] = await Promise.all([
    gatherWeek(supabase, timeZone, start, end, partial),
    gatherWeek(supabase, timeZone, `${prevYm}-01`, lastDay(prevYm), false).then((r) => r.stats),
    extraFacts(supabase, ym, timeZone),
  ]);
  if (stats.entryCount === 0 && stats.chatDays === 0 && stats.tasks.done.length === 0) return null;

  const facts = statsToText(stats, prev)
    .split("\n")
    .filter((l) => !l.startsWith("Spend by day") && !l.startsWith("Biggest non-food"))
    .join("\n")
    .replace(/last week/gi, "last month")
    .replace(/this week/gi, "this month");
  const input =
    `CURRENT_TIME: ${localIso(timeZone)}\nMONTH: ${ym}${partial ? " — MONTH STILL IN PROGRESS, so-far report" : ""}\n\n` +
    `MONTH_FACTS:\n${facts}\n${extra}`;

  let best: { text: string; bad: string[] } | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await generate({
      system: MONTHLY_REPORT_PROMPT,
      messages: [{ role: "user", content: input }],
      temperature: attempt === 0 ? 0.5 : 0.2,
      maxOutputTokens: 2200,
    });
    await logGeneration(supabase, "monthly_report", r);
    const bad = unknownNumbers(r.text, input);
    if (!best || bad.length < best.bad.length) best = { text: r.text, bad };
    if (bad.length === 0) break;
  }

  await supabase.from("insights").update({ deleted_at: new Date().toISOString() }).eq("period", "month").eq("period_start", start).is("deleted_at", null);
  const { data, error } = await supabase
    .from("insights")
    .insert({ user_id: userId, period: "month", period_start: start, content: best!.text.trim(), data: { ...stats, partial } })
    .select("id, period_start, content, created_at")
    .single();
  if (error) throw error;
  return data as MonthlyReport;
}

/** On app open (first days of a month): write last month's report if missing. */
export async function ensureLastMonthReport(supabase: SupabaseClient, userId: string, timeZone: string) {
  const ym = shiftMonth(briefingDay(timeZone).slice(0, 7), -1);
  const { data: existing } = await supabase
    .from("insights")
    .select("id, data")
    .eq("period", "month")
    .eq("period_start", `${ym}-01`)
    .is("deleted_at", null)
    .maybeSingle();
  if (existing && !(existing.data as { partial?: boolean })?.partial) return null;
  return writeMonthlyReport(supabase, userId, timeZone, ym);
}
