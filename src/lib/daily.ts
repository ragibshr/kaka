import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { generate } from "@/ai/gemini";
import { DIGEST_PROMPT, BRIEFING_PROMPT, MEMORY_PROPOSE_PROMPT } from "@/ai/prompts";
import { parseJson } from "@/ai/gemini";
import { buildTodaySummary } from "@/lib/summary";
import { localDate, localIso, tzOffsetMinutes, dayBounds } from "@/lib/time";
import { logGeneration, logApiCall } from "@/lib/logger";

const DAY_MS = 86_400_000;

/** A Date that falls in the middle of local day `ymd` (safe to pass to dayBounds/localDate). */
export function middayOf(ymd: string, timeZone: string): Date {
  const off = tzOffsetMinutes(timeZone);
  return new Date(Date.parse(`${ymd}T12:00:00Z`) - off * 60000);
}

export function addDays(ymd: string, n: number): string {
  return new Date(Date.parse(`${ymd}T12:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

/**
 * The "briefing day": the local date, except that before 3 AM it still counts as the
 * previous day — opening the app at 1 AM should not trigger tomorrow's morning briefing.
 */
export function briefingDay(timeZone: string, now: Date = new Date()): string {
  const hour = Number(localIso(timeZone, now).slice(11, 13));
  const today = localDate(timeZone, now);
  return hour < 3 ? addDays(today, -1) : today;
}

/** Write a digest for each recent day that had chat but has no digest yet (newest first, max 3). */
export async function ensureDigests(
  supabase: SupabaseClient,
  userId: string,
  timeZone: string,
  beforeDay: string
): Promise<void> {
  const since = new Date(Date.parse(`${addDays(beforeDay, -7)}T00:00:00Z`) - DAY_MS).toISOString();
  const [{ data: msgs }, { data: notes }] = await Promise.all([
    supabase
      .from("messages")
      .select("created_at")
      .is("deleted_at", null)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase.from("daily_notes").select("day, digest").gte("day", addDays(beforeDay, -8)),
  ]);
  const done = new Set((notes ?? []).filter((n) => n.digest).map((n) => n.day));
  const days = [...new Set((msgs ?? []).map((m) => localDate(timeZone, new Date(m.created_at))))]
    .filter((d) => d < beforeDay && !done.has(d))
    .slice(0, 3);

  for (const day of days) {
    try {
      await writeDigest(supabase, userId, timeZone, day);
    } catch (err) {
      await logApiCall(supabase, { provider: "gemini", endpoint: "digest", status: 500, latencyMs: 0, error: (err as Error).message });
    }
  }
}

async function writeDigest(supabase: SupabaseClient, userId: string, timeZone: string, day: string) {
  const at = middayOf(day, timeZone);
  const { start, end } = dayBounds(timeZone, at);
  const [{ data: msgs }, stats, { data: doneTasks }] = await Promise.all([
    supabase
      .from("messages")
      .select("role, content, created_at")
      .is("deleted_at", null)
      .gte("created_at", start)
      .lt("created_at", end)
      .order("created_at", { ascending: true })
      .limit(80),
    buildTodaySummary(supabase, timeZone, at, { tasks: false }),
    supabase.from("tasks").select("title").eq("status", "done").gte("done_at", start).lt("done_at", end),
  ]);
  if (!msgs?.length) return;

  const transcript = msgs
    .map((m) => `[${localIso(timeZone, new Date(m.created_at)).slice(11, 16)}] ${m.role === "user" ? "HIM" : "ADRIANA"}: ${m.content}`)
    .join("\n")
    .slice(-12000);
  const done = (doneTasks ?? []).map((t) => t.title);

  const r = await generate({
    system: DIGEST_PROMPT,
    messages: [
      {
        role: "user",
        content: `DAY: ${day}\n\nLOGGED_DATA:\n${stats}\nTasks finished: ${done.length ? done.join("; ") : "none"}\n\nCHAT:\n${transcript}`,
      },
    ],
    temperature: 0.3,
    maxOutputTokens: 600,
  });
  await logGeneration(supabase, "digest", r);

  await supabase
    .from("daily_notes")
    .upsert({ user_id: userId, day, digest: r.text.trim(), digest_at: new Date().toISOString() }, { onConflict: "user_id,day" });

  // Suggest new long-term memories from his own messages that day (he approves them in the diary)
  try {
    await proposeMemories(
      supabase,
      day,
      msgs.filter((m) => m.role === "user").map((m) => m.content).join("\n").slice(-6000)
    );
  } catch (err) {
    await logApiCall(supabase, { provider: "gemini", endpoint: "memory_propose", status: 500, latencyMs: 0, error: (err as Error).message });
  }
}

async function proposeMemories(supabase: SupabaseClient, day: string, hisMessages: string) {
  if (hisMessages.trim().length < 40) return;
  const { data: existing } = await supabase
    .from("memories")
    .select("content")
    .is("deleted_at", null)
    .in("status", ["approved", "proposed", "rejected"])
    .order("created_at", { ascending: false })
    .limit(150);
  const r = await generate({
    system: MEMORY_PROPOSE_PROMPT,
    messages: [
      {
        role: "user",
        content: `DAY: ${day}\nEXISTING_MEMORIES:\n${(existing ?? []).map((m) => `- ${m.content}`).join("\n") || "(none)"}\n\nHIS_MESSAGES:\n${hisMessages}`,
      },
    ],
    json: true,
    temperature: 0.2,
    maxOutputTokens: 500,
  });
  await logGeneration(supabase, "memory_propose", r);
  const parsed = parseJson<{ add?: { layer?: string; content?: string; importance?: number }[] }>(r.text);
  const seen = new Set((existing ?? []).map((m) => m.content.trim()));
  const rows = (parsed.add ?? [])
    .filter((a) => typeof a.content === "string" && a.content.trim().length > 4 && !seen.has(a.content.trim()))
    .slice(0, 3)
    .map((a) => ({
      layer: ["core", "episodic", "pattern"].includes(String(a.layer)) ? a.layer : "core",
      content: a.content!.trim().slice(0, 300),
      importance: Math.min(5, Math.max(1, Math.round(Number(a.importance) || 3))),
      status: "proposed",
    }));
  if (rows.length) await supabase.from("memories").insert(rows);
}

/** Today's morning briefing — generated on the first request of the day, then reused. */
export async function getOrCreateBriefing(
  supabase: SupabaseClient,
  userId: string,
  timeZone: string
): Promise<{ day: string; briefing: string | null; created: boolean }> {
  const day = briefingDay(timeZone);
  const { data: existing } = await supabase.from("daily_notes").select("briefing").eq("day", day).maybeSingle();
  if (existing?.briefing) return { day, briefing: existing.briefing, created: false };

  await ensureDigests(supabase, userId, timeZone, day);

  const yesterday = addDays(day, -1);
  const [{ data: recent }, yStats, todayInfo, { data: lastMsg }] = await Promise.all([
    supabase.from("daily_notes").select("day, digest").lt("day", day).not("digest", "is", null).order("day", { ascending: false }).limit(3),
    buildTodaySummary(supabase, timeZone, middayOf(yesterday, timeZone), { tasks: false }),
    buildTodaySummary(supabase, timeZone, middayOf(day, timeZone)),
    supabase.from("messages").select("id").is("deleted_at", null).limit(1),
  ]);

  // Brand-new account with nothing logged yet: no briefing, the welcome message is enough
  if (!lastMsg?.length) return { day, briefing: null, created: false };

  const digests = (recent ?? [])
    .map((n) => `${n.day}${n.day === yesterday ? " (yesterday)" : ""}: ${n.digest}`)
    .join("\n");
  const weekday = new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long" });
  const hour = Number(localIso(timeZone).slice(11, 13));
  const partOfDay =
    hour < 5 ? "ভোর রাত" : hour < 12 ? "সকাল" : hour < 15 ? "দুপুর" : hour < 18 ? "বিকেল" : hour < 20 ? "সন্ধ্যা" : "রাত";

  const r = await generate({
    system: BRIEFING_PROMPT,
    messages: [
      {
        role: "user",
        content:
          `CURRENT_TIME: ${localIso(timeZone)} (${weekday}) — it is ${partOfDay} now; greet for ${partOfDay}, not for another time of day\n\n` +
          `RECENT_DAY_SUMMARIES:\n${digests || "(none)"}\n\n` +
          `YESTERDAY_LOGGED_DATA (${yesterday}):\n${yStats}\n\n` +
          `TODAY (${day}) — tasks and debts:\n${todayInfo}`,
      },
    ],
    temperature: 0.6,
    maxOutputTokens: 700,
  });
  await logGeneration(supabase, "briefing", r);

  const briefing = r.text.trim();
  await supabase
    .from("daily_notes")
    .upsert({ user_id: userId, day, briefing, briefing_at: new Date().toISOString() }, { onConflict: "user_id,day" });
  return { day, briefing, created: true };
}

/** Last few days' digests, oldest first — long-term context for the chat. */
export async function recentDigests(supabase: SupabaseClient, timeZone: string, days = 7): Promise<string[]> {
  const today = localDate(timeZone);
  const { data } = await supabase
    .from("daily_notes")
    .select("day, digest")
    .lt("day", today)
    .gte("day", addDays(today, -days))
    .not("digest", "is", null)
    .order("day", { ascending: true });
  return (data ?? []).map((n) => {
    const wd = new Date(`${n.day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short" });
    return `${n.day} (${wd}): ${n.digest}`;
  });
}
