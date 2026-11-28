"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  StickyNote,
  CalendarDays,
  Archive,
  Presentation,
  FileText,
  BookHeart,
  HandCoins,
  Settings,
  MessageCircle,
  Sun,
  PiggyBank,
  Sprout,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { loadEntries, bn, money } from "@/lib/data";
import { AdrianaPortrait, type Pose } from "@/components/office/adriana-portrait";
import { SetupCard } from "@/components/pwa/setup-card";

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
  weekSpend: Record<string, number>;
  todayEntries: number;
  lent: Record<string, number>;
  memories: number;
  proposed: number;
}

const add = (m: Record<string, number>, c: string, v: number) => {
  if (Number.isFinite(v)) m[c || "AED"] = (m[c || "AED"] ?? 0) + v;
};
const moneyText = (m: Record<string, number>) => {
  const parts = Object.entries(m).filter(([, v]) => v).map(([c, v]) => money(Math.round(v * 100) / 100, c));
  return parts.length ? parts.join(" + ") : money(0, "AED");
};
function spendOf(rows: any[]) {
  const m: Record<string, number> = {};
  for (const e of rows) {
    const d = e.detail ?? {};
    if (e.category === "food" && d.cost != null) add(m, d.currency, Number(d.cost));
    if (e.category === "finance" && d.type === "expense") add(m, d.currency, Number(d.amount));
  }
  return m;
}

interface DeskObject {
  href: string;
  icon: LucideIcon;
  label: string;
  object: string;
  info?: string;
  tint: string; // icon tile colours
  badge?: number;
}

export default function OfficePage() {
  const [s, setS] = useState<Summary | null>(null);
  const [briefingReady, setBriefingReady] = useState(false);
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
    const weekStart = new Date(dayStart);
    weekStart.setDate(weekStart.getDate() - weekStart.getDay()); // Sunday

    Promise.all([
      supabase.from("tasks").select("due_date").eq("status", "open").is("deleted_at", null),
      loadEntries(supabase, { from: weekStart.toISOString(), limit: 1000 }),
      supabase.from("debts").select("amount, currency").eq("status", "open").eq("direction", "lent").is("deleted_at", null),
      supabase.from("memories").select("id", { count: "exact", head: true }).eq("status", "approved").is("deleted_at", null),
      supabase.from("memories").select("id", { count: "exact", head: true }).eq("status", "proposed").is("deleted_at", null),
    ]).then(([tasks, week, debts, mem, prop]) => {
      const open = tasks.data ?? [];
      const todayRows = week.filter((e) => new Date(e.occurred_at) >= dayStart);
      const lent: Record<string, number> = {};
      for (const d of debts.data ?? []) add(lent, d.currency, Number(d.amount));
      setS({
        dueToday: open.filter((t) => t.due_date === today).length,
        overdue: open.filter((t) => t.due_date && t.due_date < today).length,
        openTasks: open.length,
        todaySpend: spendOf(todayRows),
        weekSpend: spendOf(week),
        todayEntries: todayRows.filter((e) => e.category !== "task").length,
        lent,
        memories: mem.count ?? 0,
        proposed: prop.count ?? 0,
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

  // Adriana's pose follows the situation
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
    if (Object.keys(s.todaySpend).length) parts.push(`আজ খরচ ${moneyText(s.todaySpend)}`);
    const text = parts.join(" · ");
    return /[!?।]$/.test(text) ? text : text + "।";
  }, [s]);

  const objects: DeskObject[] = [
    {
      href: "/tasks",
      icon: StickyNote,
      label: "টাস্ক",
      object: "স্টিকি নোট বোর্ড",
      info: s ? (s.openTasks ? `${bn(s.openTasks)}টা খোলা` : "সব শেষ") : undefined,
      tint: "bg-amber-100 text-amber-800 border-amber-300",
    },
    {
      href: "/dashboard",
      icon: CalendarDays,
      label: "ড্যাশবোর্ড",
      object: "ডেস্ক ক্যালেন্ডার",
      info: s ? `আজ ${bn(s.todayEntries)}টা এন্ট্রি` : undefined,
      tint: "bg-sky-100 text-sky-800 border-sky-300",
    },
    {
      href: "/lists",
      icon: Archive,
      label: "তালিকা",
      object: "ফাইল কেবিনেট",
      info: "সব এন্ট্রি",
      tint: "bg-orange-100 text-orange-900 border-orange-300",
    },
    {
      href: "/insights",
      icon: Presentation,
      label: "বিশ্লেষণ",
      object: "চার্ট বোর্ড",
      info: s ? `এই সপ্তাহে ${moneyText(s.weekSpend)}` : undefined,
      tint: "bg-emerald-100 text-emerald-800 border-emerald-300",
    },
    {
      href: "/money",
      icon: PiggyBank,
      label: "টাকা-পয়সা",
      object: "টাকার বাক্স",
      info: "বাজেট · দেশে পাঠানো · প্রজেক্ট",
      tint: "bg-lime-100 text-lime-900 border-lime-300",
    },
    {
      href: "/goals",
      icon: Sprout,
      label: "লক্ষ্য",
      object: "টবের চারাগাছ",
      info: "অভ্যাস আর স্ট্রিক",
      tint: "bg-green-100 text-green-800 border-green-300",
    },
    {
      href: "/reports",
      icon: FileText,
      label: "রিপোর্ট",
      object: "রিপোর্ট ফোল্ডার",
      info: "সাপ্তাহিক · মাসিক",
      tint: "bg-indigo-100 text-indigo-800 border-indigo-300",
    },
    {
      href: "/debts",
      icon: HandCoins,
      label: "ধার",
      object: "ধারের খাতা",
      info: s ? (Object.keys(s.lent).length ? `পাবো ${moneyText(s.lent)}` : "কোনো পাওনা নেই") : undefined,
      tint: "bg-teal-100 text-teal-800 border-teal-300",
    },
    {
      href: "/memory",
      icon: BookHeart,
      label: "স্মৃতি",
      object: "ডায়েরি",
      info: s ? (s.proposed ? `${bn(s.proposed)}টা নতুন কথা দেখো` : `${bn(s.memories)}টা কথা মনে রাখা`) : undefined,
      badge: s?.proposed,
      tint: "bg-rose-100 text-rose-800 border-rose-300",
    },
    {
      href: "/settings",
      icon: Settings,
      label: "সেটিংস",
      object: "অফিসের সুইচবোর্ড",
      tint: "bg-slate-100 text-slate-700 border-slate-300",
    },
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-gradient-to-b from-amber-50/70 via-white to-white pb-24 md:pb-8">
      <div className="max-w-5xl mx-auto md:p-8 md:grid md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-8 md:items-start">
        {/* Adriana at her desk */}
        <section className="relative md:sticky md:top-8">
          <Link href="/chat" aria-label="Adriana-র সাথে কথা বলো" className="block">
            <AdrianaPortrait
              pose={pose}
              className="h-[52vh] min-h-[340px] max-h-[560px] md:h-[600px] md:max-h-none md:rounded-3xl md:shadow-lg"
            />
          </Link>
          {/* name plate */}
          <div className="absolute top-3 left-3 bg-white/90 backdrop-blur px-3 py-1.5 rounded-lg shadow-sm border border-amber-200">
            <p className="text-sm font-bold text-foreground leading-tight">Adriana</p>
            <p className="text-[11px] text-muted leading-tight">পার্সোনাল সেক্রেটারি</p>
          </div>
          <Link
            href="/settings"
            aria-label="সেটিংস"
            className="md:hidden absolute top-3 right-3 w-10 h-10 rounded-full bg-white/90 backdrop-blur flex items-center justify-center shadow-sm"
          >
            <Settings className="w-5 h-5 text-slate-700" />
          </Link>

          {/* speech bubble */}
          <div className="absolute left-3 right-3 bottom-3 md:left-4 md:right-4 md:bottom-4 animate-bubble-in">
            <div className="relative bg-white rounded-2xl shadow-lg border border-amber-200 px-4 py-3">
              <p className="text-[15px] font-semibold text-foreground">{greeting(hour)}</p>
              <p className="text-sm text-foreground/80 mt-0.5">{line}</p>
              <div className="flex flex-wrap gap-2 mt-3">
                <Link
                  href="/chat"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-accent text-white text-sm font-medium shadow-sm"
                >
                  <MessageCircle className="w-4 h-4" /> কথা বলো
                </Link>
                {briefingReady && (
                  <Link
                    href="/chat"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-sm font-medium"
                  >
                    <Sun className="w-4 h-4" /> আজকের ব্রিফিং
                  </Link>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Desk objects */}
        <section className="px-4 pt-5 md:p-0">
          <div className="hidden md:block mb-5">
            <h1 className="text-2xl font-bold text-foreground">Adriana-র অফিস</h1>
            <p className="text-sm text-muted">যেটা দরকার, ডেস্ক থেকে তুলে নাও</p>
          </div>
          <div className="mb-3">
            <SetupCard />
          </div>
          <h2 className="md:hidden text-sm font-semibold text-muted mb-3">Adriana-র ডেস্ক</h2>
          <div className="grid grid-cols-2 lg:grid-cols-2 gap-3">
            {objects.map((o) => (
              <Link
                key={o.href}
                href={o.href}
                className="group bg-white rounded-2xl border border-border border-b-4 border-b-[#C8A27A] p-3.5 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all flex items-start gap-3"
              >
                <span className={cn("relative w-11 h-11 shrink-0 rounded-xl border flex items-center justify-center", o.tint)}>
                  <o.icon className="w-6 h-6" />
                  {!!o.badge && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-red-600 text-white text-[11px] font-bold flex items-center justify-center">
                      {bn(o.badge)}
                    </span>
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold text-foreground leading-tight">{o.label}</span>
                  <span className="block text-[11px] text-muted leading-tight mt-0.5">{o.object}</span>
                  {o.info && <span className="block text-xs text-foreground/80 mt-1 line-clamp-2">{o.info}</span>}
                </span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
