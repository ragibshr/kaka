import { localDate, tzOffsetMinutes } from "./time";

/** UTC instant for a local wall-clock date + time in a timezone. */
export function localToUtc(date: string, time: string, timeZone: string): Date {
  const guess = Date.parse(`${date}T${time.slice(0, 5)}:00Z`);
  const off = tzOffsetMinutes(timeZone, new Date(guess));
  return new Date(guess - off * 60000);
}

/**
 * When to remind for a task (automatic rule):
 *  - has a time  → that time minus `minutesBefore`
 *  - date only   → that day at `reminderTime` (default 09:00)
 *  - no date     → the next `reminderTime` (once)
 * Returns null if that moment has already passed (except undated → next day).
 */
export function autoRemindAt(
  task: { due_date: string | null; due_time: string | null },
  opts: { timeZone: string; reminderTime: string; minutesBefore: number },
  now: Date = new Date()
): string | null {
  const { timeZone, reminderTime, minutesBefore } = opts;
  let at: Date;
  if (task.due_date && task.due_time) {
    at = new Date(localToUtc(task.due_date, task.due_time, timeZone).getTime() - minutesBefore * 60000);
    // too late for the early warning but the task time itself is still ahead → remind now-ish
    if (at <= now) {
      const due = localToUtc(task.due_date, task.due_time, timeZone);
      return due > now ? new Date(now.getTime() + 60000).toISOString() : null;
    }
  } else if (task.due_date) {
    at = localToUtc(task.due_date, reminderTime, timeZone);
    if (at <= now) return null;
  } else {
    const today = localDate(timeZone, now);
    at = localToUtc(today, reminderTime, timeZone);
    if (at <= now) at = new Date(at.getTime() + 86400000);
  }
  return at.toISOString();
}
