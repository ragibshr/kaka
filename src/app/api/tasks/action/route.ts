import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";

/** Buttons on a reminder notification: mark done, or remind again in an hour. */
export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const body = (await request.json().catch(() => null)) as { taskId?: string; action?: string } | null;
  if (!body?.taskId || !/^[0-9a-f-]{36}$/i.test(body.taskId)) {
    return NextResponse.json({ error: "taskId লাগবে" }, { status: 400 });
  }
  const patch =
    body.action === "done"
      ? { status: "done", done_at: new Date().toISOString() }
      : body.action === "snooze"
        ? { remind_at: new Date(Date.now() + 3600000).toISOString(), reminded_at: null }
        : null;
  if (!patch) return NextResponse.json({ error: "অজানা action" }, { status: 400 });
  const { error } = await auth.supabase.from("tasks").update(patch).eq("id", body.taskId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
