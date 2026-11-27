import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { getOrCreateBriefing } from "@/lib/daily";
import { isValidTimeZone } from "@/lib/time";

/**
 * Today's morning briefing from Adriana. The first call of the day writes
 * yesterday's digest and the briefing (a few seconds); later calls return the saved one.
 */
export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const body = await request.json().catch(() => ({}));
  const timeZone = isValidTimeZone(body?.timeZone) ? body.timeZone : "Asia/Dubai";
  try {
    const result = await getOrCreateBriefing(auth.supabase, auth.user.id, timeZone);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message, briefing: null }, { status: 502 });
  }
}
