import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";

/** Save this device's push subscription for the signed-in user. */
export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const body = (await request.json().catch(() => null)) as {
    subscription?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  } | null;
  const s = body?.subscription;
  if (!s?.endpoint || !s.keys?.p256dh || !s.keys?.auth || !s.endpoint.startsWith("https://")) {
    return NextResponse.json({ error: "ভুল সাবস্ক্রিপশন" }, { status: 400 });
  }
  // an endpoint can only belong to one user; remove an older copy first
  await auth.supabase.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
  const { error } = await auth.supabase.from("push_subscriptions").insert({
    endpoint: s.endpoint,
    p256dh: s.keys.p256dh,
    auth: s.keys.auth,
    user_agent: request.headers.get("user-agent")?.slice(0, 200) ?? null,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const body = (await request.json().catch(() => null)) as { endpoint?: string } | null;
  if (body?.endpoint) await auth.supabase.from("push_subscriptions").delete().eq("endpoint", body.endpoint);
  return NextResponse.json({ ok: true });
}
