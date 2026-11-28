import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { checkBudgetAlerts } from "@/lib/budget-alerts";
import { isValidTimeZone } from "@/lib/time";

/** Called by the app after a manual money entry. */
export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const body = await request.json().catch(() => ({}));
  const timeZone = isValidTimeZone(body?.timeZone) ? body.timeZone : "Asia/Dubai";
  const alerts = await checkBudgetAlerts(auth.supabase, timeZone).catch(() => []);
  return NextResponse.json({ alerts });
}
