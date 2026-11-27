import "server-only";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { createClient as createSupabaseClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

type AuthOk = { ok: true; user: User; supabase: SupabaseClient };
type AuthFail = { ok: false; response: NextResponse };

const unauthorized = (): AuthFail => ({
  ok: false,
  response: NextResponse.json({ error: "লগইন করা নেই" }, { status: 401 }),
});

/**
 * Use at the top of every API route: returns the signed-in user or a 401 response.
 * Accepts the normal cookie session, or "Authorization: Bearer <access token>"
 * (handy for testing or for other clients such as a future Telegram bot).
 */
export async function requireUser(): Promise<AuthOk | AuthFail> {
  const authHeader = (await headers()).get("authorization");
  const bearer = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;

  if (bearer) {
    const supabase = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { global: { headers: { Authorization: `Bearer ${bearer}` } }, auth: { persistSession: false } }
    );
    const { data, error } = await supabase.auth.getUser(bearer);
    if (error || !data.user) return unauthorized();
    return { ok: true, user: data.user, supabase };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return unauthorized();
  return { ok: true, user, supabase };
}
