import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { pushToUser, pushConfigured } from "@/lib/push";

/** Send a test notification to all of the user's devices. */
export async function POST() {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  if (!pushConfigured()) return NextResponse.json({ error: "সার্ভারে VAPID কী সেট নেই" }, { status: 500 });
  const res = await pushToUser(auth.supabase, {
    title: "Adriana",
    body: "নোটিফিকেশন ঠিকঠাক কাজ করছে 🌸",
    url: "/",
    tag: "test",
  });
  return NextResponse.json({ ok: true, ...res });
}
