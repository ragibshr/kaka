import "server-only";
import webpush from "web-push";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  taskId?: string;
  /** show "শেষ" / "১ ঘণ্টা পরে" buttons */
  taskActions?: boolean;
}

export interface Sub {
  endpoint: string;
  p256dh: string;
  auth: string;
}

let configured = false;
export function pushConfigured(): boolean {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  if (!configured) {
    // VAPID "subject" identifies the sender to push services; the app URL is enough
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || "https://kaka-one-nu.vercel.app", pub, priv);
    configured = true;
  }
  return true;
}

/** Send one payload to several devices. Returns endpoints that are gone (uninstalled / expired). */
export async function sendPush(subs: Sub[], payload: PushPayload): Promise<{ sent: number; dead: string[] }> {
  if (!pushConfigured() || subs.length === 0) return { sent: 0, dead: [] };
  const dead: string[] = [];
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(payload),
          { TTL: 6 * 3600, urgency: "high" }
        );
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) dead.push(s.endpoint);
      }
    })
  );
  return { sent, dead };
}

/** Push to all of the signed-in user's devices (uses their own session; RLS limits to their rows). */
export async function pushToUser(supabase: SupabaseClient, payload: PushPayload) {
  const { data } = await supabase.from("push_subscriptions").select("endpoint, p256dh, auth");
  const res = await sendPush((data ?? []) as Sub[], payload);
  if (res.dead.length) await supabase.from("push_subscriptions").delete().in("endpoint", res.dead);
  return res;
}

/** Remove dead endpoints reported by a cron tick (no user session there). */
export async function dropDeadEndpoints(endpoints: string[]) {
  if (!endpoints.length) return;
  const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });
  for (const ep of endpoints) {
    await anon.rpc("kaka_drop_push", { p_endpoint: ep, p_secret: process.env.TICK_SECRET });
  }
}
