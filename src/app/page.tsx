"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Menu, MessageCircle, Settings, Sun } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { bn, money } from "@/lib/data";
import { AdrianaPortrait, type Pose } from "@/components/office/adriana-portrait";
import { SetupCard } from "@/components/pwa/setup-card";
import { MenuSheet } from "@/components/layout/menu-sheet";

const tz = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Dubai";
  } catch {
    return "Asia/Dubai";
  }
};

function ymd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function greeting(h: number) {
  if (h < 5) return "এত রাতে জেগে আছো?";
  if (h < 12) return "শুভ সকাল!";
  if (h < 15) return "শুভ দুপুর!";
  if (h < 18) return "শুভ বিকেল!";
  if (h < 20) return "শুভ সন্ধ্যা!";
  return "শুভ রাত্রি!";
}

interface Summary {
  dueToday: number;
  overdue: number;
  openTasks: number;
  todaySpend: Record<string, number>;
  todayEntries: number;
}

/** Home: Adriana at her desk, one line about today, and three buttons — everything else is in the ☰ menu. */
export default function OfficePage() {
  const [s, setS] = useState<Summary | null>(null);
  const [briefingReady, setBriefingReady] = useState(false);
  const [menu, setMenu] = useState(false);
  const [hour, setHour] = useState(() => new Date().getHours());

  useEffect(() => {
    const t = setInterval(() => setHour(new Date().getHours()), 60_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const supabase = createClient();
    const now = new Date();
    const today = ymd(now);
    const dayStart = new Date(now);
    dayStart.setHours(0, 0, 0, 0);
    const from = dayStart.toISOString();

    Promise.all([
      supabase.from("tasks").select("due_date").eq("status", "open").is("deleted_at", null),
      supabase.from("finance_logs").select("amount, currency").eq("type", "expense").is("deleted_at", null).gte("occurred_at", from),
      supabase.from("food_logs").select("cost, currency").is("deleted_at", null).gte("occurred_at", from),
      supabase.from("entries").select("id", { count: "exact", head: true }).is("deleted_at", null).neq("category", "task").gte("occurred_at", from),
    ]).then(([tasks, fin, food, entries]) => {
      const open = tasks.data ?? [];
      const spend: Record<string, number> = {};
      const add = (c: string, v: number) => {
        if (Number.isFinite(v)) spend[c || "AED"] = (spend[c || "AED"] ?? 0) + v;
      };
      for (const f of fin.data ?? []) add(f.currency, Number(f.amount));
      for (const f of food.data ?? []) if (f.cost != null) add(f.currency, Number(f.cost));
      setS({
        dueToday: open.filter((t) => t.due_date === today).length,
        overdue: open.filter((t) => t.due_date && t.due_date < today).length,
        openTasks: open.length,
        todaySpend: spend,
        todayEntries: entries.count ?? 0,
      });
    });

    // Prepare today's briefing in the background so the chat opens instantly
    fetch("/api/briefing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ timeZone: tz() }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setBriefingReady(Boolean(d?.briefing)))
      .catch(() => null);
  }, []);

  const pose: Pose = useMemo(() => {
    if (!s) return "welcome";
    if (s.overdue > 0) return "thinking";
    if (s.openTasks === 0 && s.todayEntries > 0) return "happy";
    if (hour < 11) return "welcome";
    return "writing";
  }, [s, hour]);

  const line = useMemo(() => {
    if (!s) return "এক মিনিট, আজকের ফাইলগুলো দেখছি...";
    const parts: string[] = [];
    if (s.overdue) parts.push(`${bn(s.overdue)}টা কাজের সময় পেরিয়ে গেছে`);
    if (s.dueToday) parts.push(`আজ ${bn(s.dueToday)}টা কাজ বাকি`);
    if (!s.overdue && !s.dueToday) parts.push(s.openTasks ? "আজকের জন্য কোনো কাজ নেই" : "সব কাজ শেষ, দারুণ!");
    const spend = Object.entries(s.todaySpend).filter(([, v]) => v);
    if (spend.length) parts.push(`আজ খরচ ${spend.map(([c, v]) => money(Math.round(v * 100) / 100, c)).join(" + ")}`);
    const text = parts.join(" · ");
    return /[!?।]$/.test(text) ? text : text + "।";
  }, [s]);

  return (
    <div className="relative flex-1 min-h-0 overflow-hidden bg-amber-50">
      <AdrianaPortrait pose={pose} className="absolute inset-0 w-full h-full" />

      {/* name plate */}
      <div className="absolute top-4 left-4 bg-white/90 backdrop-blur px-3 py-1.5 rounded-xl shadow-sm border border-amber-200">
        <p className="text-sm font-bold text-foreground leading-tight">Adriana</p>
        <p className="text-[11px] text-muted leading-tight">পার্সোনাল সেক্রেটারি</p>
      </div>

      {/* bottom card: one line about today + three buttons */}
      <div className="absolute left-3 right-3 bottom-4 md:left-1/2 md:-translate-x-1/2 md:w-[440px] space-y-2">
        <SetupCard />
        <div className="bg-white/95 backdrop-blur rounded-3xl shadow-xl border border-amber-200 p-4 animate-bubble-in">
          <p className="text-[15px] font-semibold text-foreground">{greeting(hour)}</p>
          <p className="text-sm text-foreground/80 mt-0.5 line-clamp-2">{line}</p>
          {briefingReady && (
            <Link href="/chat" className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-amber-800">
              <Sun className="w-3.5 h-3.5" /> আজকের ব্রিফিং তৈরি — চ্যাটে দেখো
            </Link>
          )}
          <div className="flex items-center gap-2 mt-3">
            <button
              onClick={() => setMenu(true)}
              aria-label="মেনু"
              className="w-12 h-12 shrink-0 rounded-2xl border border-border bg-surface flex items-center justify-center text-foreground"
            >
              <Menu className="w-6 h-6" />
            </button>
            <Link
              href="/chat"
              className="flex-1 h-12 rounded-2xl bg-accent text-white font-semibold flex items-center justify-center gap-2 shadow-sm"
            >
              <MessageCircle className="w-5 h-5" /> কথা বলো
            </Link>
            <Link
              href="/settings"
              aria-label="সেটিংস"
              className="w-12 h-12 shrink-0 rounded-2xl border border-border bg-surface flex items-center justify-center text-foreground"
            >
              <Settings className="w-6 h-6" />
            </Link>
          </div>
        </div>
      </div>

      <MenuSheet open={menu} onClose={() => setMenu(false)} />
    </div>
  );
}
