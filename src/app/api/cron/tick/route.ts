import { NextResponse, type NextRequest } from "next/server";
import { sendPush, dropDeadEndpoints, type Sub } from "@/lib/push";

/**
 * Called every minute by Supabase pg_cron (public.kaka_tick) — only when reminders are due.
 * Body: { reminders: [{ task_id, title, due_date, due_time, priority, endpoint, p256dh, auth }] }
 */
export async function POST(request: NextRequest) {
  const secret = process.env.TICK_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as {
    reminders?: (Sub & { task_id: string; title: string; due_time: string | null; priority: string })[];
  } | null;
  const reminders = body?.reminders ?? [];
  let sent = 0;
  const dead: string[] = [];
  for (const r of reminders) {
    const time = r.due_time ? ` · ${r.due_time.slice(0, 5)}` : "";
    const res = await sendPush([r], {
      title: `${r.priority === "high" ? "⚠️ " : ""}মনে আছে? — Adriana`,
      body: `${r.title}${time}`,
      url: "/tasks",
      tag: `task-${r.task_id}`,
      taskId: r.task_id,
      taskActions: true,
    });
    sent += res.sent;
    dead.push(...res.dead);
  }
  await dropDeadEndpoints([...new Set(dead)]);
  return NextResponse.json({ ok: true, received: reminders.length, sent, dead: dead.length });
}
