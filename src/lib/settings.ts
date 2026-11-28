import type { SupabaseClient } from "@supabase/supabase-js";

export interface UserSettings {
  timezone: string;
  currency: string;
  reminder_time: string; // "HH:MM"
  reminder_minutes_before: number;
  voice_enabled: boolean;
  voice_rate: number;
  voice_source: "device" | "cloud";
  pin_hash: string | null;
  pin_lock_minutes: number;
}

export const DEFAULT_SETTINGS: UserSettings = {
  timezone: "Asia/Dubai",
  currency: "AED",
  reminder_time: "09:00",
  reminder_minutes_before: 30,
  voice_enabled: true,
  voice_rate: 1,
  voice_source: "device",
  pin_hash: null,
  pin_lock_minutes: 5,
};

/** Read the user's settings row (defaults if none yet). Works on server and browser clients. */
export async function getSettings(supabase: SupabaseClient, userId?: string): Promise<UserSettings> {
  let q = supabase.from("user_settings").select("*");
  if (userId) q = q.eq("user_id", userId);
  const { data } = await q.maybeSingle();
  if (!data) return { ...DEFAULT_SETTINGS };
  return {
    ...DEFAULT_SETTINGS,
    ...data,
    reminder_time: String(data.reminder_time ?? "09:00").slice(0, 5),
    voice_rate: Number(data.voice_rate ?? 1),
  };
}

/** Upsert part of the settings (browser). */
export async function saveSettings(supabase: SupabaseClient, patch: Partial<UserSettings>) {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("লগইন নেই");
  const { error } = await supabase.from("user_settings").upsert({ user_id: u.user.id, ...patch }, { onConflict: "user_id" });
  if (error) throw error;
}

/** Tables wiped by "start fresh" (children first). Settings, push devices and the account stay. */
export const WIPE_TABLES = [
  "goal_checkins",
  "goals",
  "debt_settlements",
  "entry_history",
  "work_logs",
  "food_logs",
  "finance_logs",
  "debts",
  "health_logs",
  "social_logs",
  "career_logs",
  "tasks",
  "entries",
  "messages",
  "memories",
  "insights",
  "daily_notes",
  "budgets",
  "projects",
  "sent_alerts",
  "api_log",
] as const;
