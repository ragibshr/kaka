import type { SupabaseClient } from "@supabase/supabase-js";
import { dayBounds, localDate } from "./time";
import { SPEND_BN } from "./forms";

/** "YYYY-MM" for the month containing `at` in the timezone. */
export function monthOf(timeZone: string, at: Date = new Date()): string {
  return localDate(timeZone, at).slice(0, 7);
}

export function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 15));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** UTC instants for the first moment of the month and of the next month. */
export function monthBounds(ym: string, timeZone: string): { from: string; to: string } {
  const first = new Date(`${ym}-01T12:00:00Z`);
  const next = new Date(`${shiftMonth(ym, 1)}-01T12:00:00Z`);
  return { from: dayBounds(timeZone, first).start, to: dayBounds(timeZone, next).start };
}

export interface BudgetRow {
  id: string;
  category: string;
  monthly_limit: number;
  currency: string;
}

export interface BudgetStatus extends BudgetRow {
  spent: number;
  pct: number;
  label: string;
}

/** Spending per category in a month (food logs count as "food"), per currency. */
export async function monthSpend(supabase: SupabaseClient, ym: string, timeZone: string) {
  const { from, to } = monthBounds(ym, timeZone);
  const [fin, food] = await Promise.all([
    supabase
      .from("finance_logs")
      .select("type, amount, currency, category, amount_bdt, rate, project_id, occurred_at, note, counterparty")
      .is("deleted_at", null)
      .gte("occurred_at", from)
      .lt("occurred_at", to),
    supabase.from("food_logs").select("cost, currency, occurred_at").is("deleted_at", null).gte("occurred_at", from).lt("occurred_at", to),
  ]);
  const byCat: Record<string, Record<string, number>> = {};
  const add = (cat: string, cur: string, v: number) => {
    if (!Number.isFinite(v)) return;
    const c = (byCat[cat] ??= {});
    c[cur] = Math.round(((c[cur] ?? 0) + v) * 100) / 100;
  };
  const rows = fin.data ?? [];
  for (const r of rows) if (r.type === "expense") add(r.category || "other", r.currency, Number(r.amount));
  for (const f of food.data ?? []) if (f.cost != null) add("food", f.currency, Number(f.cost));
  return { byCat, finance: rows, foodCount: (food.data ?? []).length };
}

export async function budgetStatus(supabase: SupabaseClient, ym: string, timeZone: string): Promise<BudgetStatus[]> {
  const [{ data: budgets }, spend] = await Promise.all([
    supabase.from("budgets").select("id, category, monthly_limit, currency").is("deleted_at", null),
    monthSpend(supabase, ym, timeZone),
  ]);
  return (budgets ?? []).map((b) => {
    const spent = spend.byCat[b.category]?.[b.currency] ?? 0;
    const limit = Number(b.monthly_limit);
    return {
      ...b,
      monthly_limit: limit,
      spent,
      pct: limit > 0 ? Math.round((spent / limit) * 100) : 0,
      label: SPEND_BN[b.category] ?? b.category,
    };
  });
}
