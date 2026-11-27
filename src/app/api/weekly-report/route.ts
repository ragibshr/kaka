import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { ensureLastWeekReport, weekStartOf, writeWeeklyReport } from "@/lib/weekly";
import { briefingDay } from "@/lib/daily";
import { isValidTimeZone } from "@/lib/time";

/**
 * mode "auto"    — called when the app opens: writes last week's report if it is missing
 *                  (normally on Sunday morning). Returns { report } only if it was just created.
 * mode "current" — "so far" report for the week in progress (reports page button).
 */
export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const body = await request.json().catch(() => ({}));
  const timeZone = isValidTimeZone(body?.timeZone) ? body.timeZone : "Asia/Dubai";
  try {
    if (body?.mode === "current") {
      const report = await writeWeeklyReport(auth.supabase, auth.user.id, timeZone, weekStartOf(briefingDay(timeZone)), true);
      return NextResponse.json({ report, empty: !report });
    }
    const report = await ensureLastWeekReport(auth.supabase, auth.user.id, timeZone);
    return NextResponse.json({ report, created: Boolean(report) });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message, report: null }, { status: 502 });
  }
}
