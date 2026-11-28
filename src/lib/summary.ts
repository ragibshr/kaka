import type { SupabaseClient } from "@supabase/supabase-js";
import { dayBounds, localDate } from "@/lib/time";
import { budgetStatus, monthOf } from "@/lib/budget";
import { goalProgress, goalsLine } from "@/lib/goals";

function sumBy(rows: { amount: number | null; currency: string }[]) {
  const totals: Record<string, number> = {};
  for (const r of rows) {
    if (r.amount == null) continue;
    totals[r.currency] = (totals[r.currency] ?? 0) + Number(r.amount);
  }
  return Object.entries(totals)
    .map(([c, v]) => `${Math.round(v * 100) / 100} ${c}`)
    .join(", ");
}

/** Plain-text facts about today, given to the chat model so it can answer "how much did I spend". */
export async function buildTodaySummary(
  supabase: SupabaseClient,
  timeZone: string,
  at: Date = new Date(),
  opts: { tasks?: boolean } = {}
): Promise<string> {
  const includeTasks = opts.tasks ?? true;
  const { start, end } = dayBounds(timeZone, at);
  const today = localDate(timeZone, at);

  const [fin, food, work, health, debts, tasks, budgets, goals] = await Promise.all([
    supabase.from("finance_logs").select("type, amount, currency, note, counterparty")
      .is("deleted_at", null).gte("occurred_at", start).lt("occurred_at", end),
    supabase.from("food_logs").select("meal_type, description, cost, currency")
      .is("deleted_at", null).gte("occurred_at", start).lt("occurred_at", end),
    supabase.from("work_logs").select("punch_in, punch_out, hours")
      .is("deleted_at", null).eq("work_date", today),
    supabase.from("health_logs").select("kind, value")
      .is("deleted_at", null).gte("occurred_at", start).lt("occurred_at", end),
    supabase.from("debts").select("counterparty, direction, amount, currency")
      .is("deleted_at", null).eq("status", "open"),
    supabase.from("tasks").select("title, due_date, due_time, priority")
      .is("deleted_at", null).eq("status", "open")
      .order("due_date", { ascending: true, nullsFirst: false }).limit(30),
    includeTasks ? budgetStatus(supabase, monthOf(timeZone, at), timeZone).catch(() => []) : Promise.resolve([]),
    includeTasks ? goalProgress(supabase, timeZone, 21).catch(() => []) : Promise.resolve([]),
  ]);

  const lines: string[] = [`Date: ${today}`];
  const finRows = fin.data ?? [];
  const expenses = finRows.filter((r) => r.type === "expense");
  const income = finRows.filter((r) => r.type === "income");
  const foodSpend = (food.data ?? [])
    .filter((f) => f.cost != null)
    .map((f) => ({ amount: Number(f.cost), currency: f.currency }));
  const allSpend = [...expenses.map((e) => ({ amount: Number(e.amount), currency: e.currency })), ...foodSpend];
  lines.push(`Total spent (expenses + food): ${allSpend.length ? sumBy(allSpend) : "nothing"}`);
  if (expenses.length) {
    lines.push(
      "Non-food expense items: " +
        expenses.map((e) => `${e.amount} ${e.currency}${e.note ? ` (${e.note})` : ""}`).join("; ")
    );
  }
  if (income.length) lines.push(`Income today: ${sumBy(income)}`);
  const sentHome = finRows.filter((r) => r.type === "remittance");
  if (sentHome.length) lines.push(`Sent home today: ${sumBy(sentHome)}`);
  if (food.data?.length) {
    lines.push(
      "Meals: " +
        food.data.map((f) => `${f.meal_type}: ${f.description}${f.cost != null ? ` (${f.cost} ${f.currency})` : ""}`).join("; ")
    );
  }
  if (work.data?.length) {
    lines.push(
      "Work: " +
        work.data
          .map((w) => [w.punch_in && `in ${w.punch_in}`, w.punch_out && `out ${w.punch_out}`, w.hours && `${w.hours}h`].filter(Boolean).join(" "))
          .join("; ")
    );
  }
  if (health.data?.length) lines.push("Health: " + health.data.map((h) => `${h.kind}: ${h.value}`).join("; "));
  const open = debts.data ?? [];
  if (open.length) {
    lines.push(
      "Open debts: " +
        open.map((d) => `${d.counterparty} ${d.direction === "lent" ? "owes me" : "I owe"} ${d.amount} ${d.currency}`).join("; ")
    );
  }
  const openTasks = includeTasks ? (tasks.data ?? []) : [];
  if (!includeTasks) {
    // caller only wants that day's activity
  } else if (openTasks.length) {
    const fmt = (t: (typeof openTasks)[number]) =>
      `${t.title}${t.due_time ? ` at ${String(t.due_time).slice(0, 5)}` : ""}${t.priority === "high" ? " (urgent)" : ""}`;
    const overdue = openTasks.filter((t) => t.due_date && t.due_date < today);
    const dueToday = openTasks.filter((t) => t.due_date === today);
    const upcoming = openTasks.filter((t) => t.due_date && t.due_date > today).slice(0, 5);
    const undated = openTasks.filter((t) => !t.due_date);
    if (overdue.length) lines.push("Overdue tasks: " + overdue.map((t) => `${fmt(t)} (was due ${t.due_date})`).join("; "));
    lines.push("Tasks due today: " + (dueToday.length ? dueToday.map(fmt).join("; ") : "none"));
    if (upcoming.length) lines.push("Upcoming tasks: " + upcoming.map((t) => `${fmt(t)} (${t.due_date})`).join("; "));
    if (undated.length) lines.push("Tasks without a date: " + undated.map(fmt).join("; "));
  } else {
    lines.push("Open tasks: none");
  }
  if (budgets.length) {
    lines.push(
      "Budgets this month: " +
        budgets.map((b) => `${b.category} ${b.pct}% used (${b.spent} of ${b.monthly_limit} ${b.currency})`).join("; ")
    );
  }
  const gl = goalsLine(goals);
  if (gl) lines.push(gl);
  return lines.join("\n");
}
