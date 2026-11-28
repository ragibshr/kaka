import type { SupabaseClient } from "@supabase/supabase-js";
import { addDaysYmd, localDate } from "./time-extra";

export interface Goal {
  id: string;
  title: string;
  metric: "exercise" | "sleep" | "custom";
  times_per_week: number;
  target_value: number | null;
  active: boolean;
}

export interface GoalProgress extends Goal {
  /** days (YYYY-MM-DD) that count as done — manual ticks plus automatic ones from health logs */
  doneDays: Set<string>;
  manualDays: Set<string>;
  thisWeek: number;
  streak: number; // days for daily goals, weeks for weekly goals
  streakUnit: "day" | "week";
}

const weekStart = (ymd: string) => addDaysYmd(ymd, -new Date(`${ymd}T12:00:00Z`).getUTCDay());

/** Load goals with their check-ins and automatic ticks for the last `days` days. */
export async function goalProgress(supabase: SupabaseClient, timeZone: string, days = 70): Promise<GoalProgress[]> {
  const today = localDate(timeZone);
  const from = addDaysYmd(today, -days);
  const [{ data: goals }, { data: checks }, { data: health }] = await Promise.all([
    supabase.from("goals").select("id, title, metric, times_per_week, target_value, active").is("deleted_at", null).order("created_at"),
    supabase.from("goal_checkins").select("goal_id, day").gte("day", from),
    supabase
      .from("health_logs")
      .select("kind, numeric_value, occurred_at")
      .is("deleted_at", null)
      .in("kind", ["exercise", "sleep"])
      .gte("occurred_at", new Date(Date.parse(`${from}T00:00:00Z`) - 86400000).toISOString()),
  ]);
  const exerciseDays = new Set<string>();
  const sleepByDay: Record<string, number | null> = {};
  for (const h of health ?? []) {
    const d = localDate(timeZone, new Date(h.occurred_at));
    if (h.kind === "exercise") exerciseDays.add(d);
    if (h.kind === "sleep") sleepByDay[d] = Math.max(sleepByDay[d] ?? 0, Number(h.numeric_value ?? 0)) || null;
  }

  return ((goals ?? []) as Goal[]).map((g) => {
    const manual = new Set((checks ?? []).filter((c) => c.goal_id === g.id).map((c) => c.day as string));
    const done = new Set(manual);
    if (g.metric === "exercise") exerciseDays.forEach((d) => done.add(d));
    if (g.metric === "sleep") {
      for (const [d, v] of Object.entries(sleepByDay)) {
        if (!g.target_value || (v != null && v >= Number(g.target_value))) done.add(d);
      }
    }
    const ws = weekStart(today);
    let thisWeek = 0;
    for (let i = 0; i < 7; i++) if (done.has(addDaysYmd(ws, i))) thisWeek++;

    let streak = 0;
    const daily = g.times_per_week >= 7;
    if (daily) {
      // today not done yet doesn't break the streak
      let d = done.has(today) ? today : addDaysYmd(today, -1);
      while (done.has(d)) {
        streak++;
        d = addDaysYmd(d, -1);
      }
    } else {
      // count past full weeks that met the target (this week counts once it is met)
      if (thisWeek >= g.times_per_week) streak = 1;
      let w = addDaysYmd(ws, -7);
      for (;;) {
        let n = 0;
        for (let i = 0; i < 7; i++) if (done.has(addDaysYmd(w, i))) n++;
        if (n < g.times_per_week) break;
        streak++;
        w = addDaysYmd(w, -7);
        if (streak > 52) break;
      }
    }
    return { ...g, doneDays: done, manualDays: manual, thisWeek, streak, streakUnit: daily ? "day" : "week" };
  });
}

/** One line for the chat/briefing context. */
export function goalsLine(goals: GoalProgress[]): string {
  const active = goals.filter((g) => g.active);
  if (!active.length) return "";
  return (
    "Goals: " +
    active
      .map((g) => `${g.title} — this week ${g.thisWeek}/${g.times_per_week}, streak ${g.streak} ${g.streakUnit}${g.streak === 1 ? "" : "s"}`)
      .join("; ")
  );
}
