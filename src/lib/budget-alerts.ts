import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { budgetStatus, monthOf } from "./budget";
import { pushToUser } from "./push";

/**
 * After money is saved: if a budget crossed 80% or 100% this month, notify once
 * (sent_alerts remembers which level was already sent). Returns the new alert lines.
 */
export async function checkBudgetAlerts(supabase: SupabaseClient, timeZone: string): Promise<string[]> {
  const ym = monthOf(timeZone);
  const status = await budgetStatus(supabase, ym, timeZone);
  const out: string[] = [];
  for (const b of status) {
    const level = b.pct >= 100 ? 100 : b.pct >= 80 ? 80 : 0;
    if (!level) continue;
    const key = `budget:${b.category}:${ym}:${level}`;
    const { error } = await supabase.from("sent_alerts").insert({ key });
    if (error) continue; // already sent (unique key) or failed
    if (level === 100) await supabase.from("sent_alerts").insert({ key: `budget:${b.category}:${ym}:80` });
    const line =
      level === 100
        ? `${b.label} বাজেট শেষ! এই মাসে ${b.spent} / ${b.monthly_limit} ${b.currency} খরচ হয়েছে।`
        : `${b.label} বাজেটের ${b.pct}% খরচ হয়ে গেছে (${b.spent} / ${b.monthly_limit} ${b.currency})।`;
    out.push(line);
    await pushToUser(supabase, { title: level === 100 ? "⚠️ বাজেট শেষ — Adriana" : "বাজেট সতর্কতা — Adriana", body: line, url: "/money", tag: key });
  }
  return out;
}
