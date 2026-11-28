import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { ensureLastMonthReport, writeMonthlyReport } from "@/lib/monthly";
import { briefingDay } from "@/lib/daily";
import { isValidTimeZone } from "@/lib/time";

/**
 * mode "auto"    — on app open: writes last month's report if missing (1st of the month).
 * mode "current" — so-far report for this month (reports page button).
 */
export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const body = await request.json().catch(() => ({}));
  const timeZone = isValidTimeZone(body?.timeZone) ? body.timeZone : "Asia/Dubai";
  try {
    if (body?.mode === "current") {
      const report = await writeMonthlyReport(auth.supabase, auth.user.id, timeZone, briefingDay(timeZone).slice(0, 7));
      return NextResponse.json({ report, empty: !report });
    }
    const report = await ensureLastMonthReport(auth.supabase, auth.user.id, timeZone);
    return NextResponse.json({ report, created: Boolean(report) });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message, report: null }, { status: 502 });
  }
}
