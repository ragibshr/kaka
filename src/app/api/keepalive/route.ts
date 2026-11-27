import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";

/**
 * Daily "stay awake" ping, called by Vercel Cron (see vercel.json).
 * Supabase pauses free projects after 7 days without activity; one tiny
 * query a day keeps the Kaka database running.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false } }
  );
  const start = Date.now();
  // RLS returns no rows to an anonymous caller, but the query still reaches Postgres
  const { error } = await supabase.from("messages").select("id").limit(1);

  return NextResponse.json(
    { ok: !error, latencyMs: Date.now() - start, at: new Date().toISOString(), error: error?.message },
    { status: error ? 500 : 200 }
  );
}
