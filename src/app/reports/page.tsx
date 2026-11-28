"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useEffect, useState } from "react";
import Link from "next/link";
import { FileText, Loader2, RefreshCw, Wallet, Briefcase, Utensils, CheckSquare, ChevronDown, ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { bn, money } from "@/lib/data";

interface Report {
  id: string;
  period_start: string;
  content: string;
  data: any;
  created_at: string;
}

function addDays(ymd: string, n: number) {
  return new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
}
function rangeLabel(r: Report, period: Period) {
  if (period === "month") {
    return new Date(`${r.period_start}T12:00:00Z`).toLocaleDateString("bn-BD", { month: "long", year: "numeric" });
  }
  const end = r.data?.end ?? addDays(r.period_start, 6);
  const f = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("bn-BD", { day: "numeric", month: "short" });
  return `${f(r.period_start)} – ${f(end)}`;
}
function moneyText(m: Record<string, number> | undefined) {
  const parts = Object.entries(m ?? {}).map(([c, v]) => money(v, c));
  return parts.length ? parts.join(" + ") : "—";
}

const tz = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Dubai";
  } catch {
    return "Asia/Dubai";
  }
};

type Period = "week" | "month";

function ReportCard({ r, open, onToggle, period }: { r: Report; open: boolean; onToggle: () => void; period: Period }) {
  const d = r.data ?? {};
  const stats = [
    { icon: Wallet, label: "খরচ", value: moneyText(d.spend?.total) },
    { icon: Utensils, label: "খাবার", value: d.food ? `${bn(d.food.meals)} বেলা` : "—" },
    { icon: Briefcase, label: "কাজ", value: d.work?.days ? `${bn(d.work.days)} দিন` : "—" },
    { icon: CheckSquare, label: "টাস্ক শেষ", value: bn(d.tasks?.done?.length ?? 0) },
  ];
  return (
    <article className="bg-white border border-border rounded-xl shadow-sm overflow-hidden">
      <button onClick={onToggle} className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left">
        <div>
          <p className="text-sm font-semibold text-foreground">{rangeLabel(r, period)}</p>
          <p className="text-xs text-muted">
            {period === "month"
              ? d.partial
                ? "চলতি মাস — এখন পর্যন্ত"
                : "মাসিক রিপোর্ট"
              : d.partial
                ? "চলতি সপ্তাহ — এখন পর্যন্ত"
                : "সাপ্তাহিক রিপোর্ট"}
          </p>
        </div>
        <ChevronDown className={cn("w-5 h-5 text-muted transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {stats.map((s) => (
              <div key={s.label} className="bg-surface rounded-lg px-3 py-2">
                <p className="text-[11px] text-muted flex items-center gap-1">
                  <s.icon className="w-3.5 h-3.5" /> {s.label}
                </p>
                <p className="text-sm font-semibold text-foreground">{s.value}</p>
              </div>
            ))}
          </div>
          <div className="text-[15px] text-foreground whitespace-pre-wrap" style={{ lineHeight: "1.7" }}>
            {r.content}
          </div>
        </div>
      )}
    </article>
  );
}

export default function ReportsPage() {
  const [reports, setReports] = useState<Report[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period>("week");

  const load = async (p: Period = period) => {
    const { data } = await createClient()
      .from("insights")
      .select("id, period_start, content, data, created_at")
      .eq("period", p)
      .is("deleted_at", null)
      .order("period_start", { ascending: false })
      .limit(52);
    const list = (data ?? []) as Report[];
    setReports(list);
    setOpenId(list[0]?.id ?? null);
  };

  const switchTo = (p: Period) => {
    setPeriod(p);
    setReports(null);
    setNote(null);
    void load(p);
  };

  useEffect(() => {
    // also catches last week's report if it has not been written yet
    fetch("/api/weekly-report", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ timeZone: tz(), mode: "auto" }),
    })
      .catch(() => null)
      .finally(() => void load("week"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const makeCurrent = async () => {
    setMaking(true);
    setNote(null);
    try {
      const res = await fetch(period === "month" ? "/api/monthly-report" : "/api/weekly-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ timeZone: tz(), mode: "current" }),
      });
      const j = await res.json();
      if (!res.ok) setNote("রিপোর্ট বানানো গেল না, একটু পরে আবার চেষ্টা করো।");
      else if (j.empty) setNote("এখনো কিছু লেখা হয়নি — রিপোর্ট বানানোর মতো তথ্য নেই।");
      else {
        await load();
        setOpenId(j.report.id);
      }
    } finally {
      setMaking(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-background pb-24 md:pb-8">
      <header className="px-4 md:px-8 py-4 border-b border-border bg-white/95 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-3xl mx-auto flex items-center gap-3">
          <Link href="/insights" className="md:hidden w-9 h-9 -ml-2 rounded-full flex items-center justify-center text-muted">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div className="flex-1">
            <h1 className="text-xl md:text-2xl font-bold text-foreground">রিপোর্ট</h1>
            <p className="text-xs md:text-sm text-muted">রবিবার সকালে সাপ্তাহিক, মাসের ১ তারিখে মাসিক রিপোর্ট</p>
          </div>
        </div>
      </header>

      <div className="max-w-3xl mx-auto p-4 md:p-8 space-y-4">
        <div className="flex p-1 bg-surface rounded-xl border border-border">
          {(
            [
              ["week", "সাপ্তাহিক"],
              ["month", "মাসিক"],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              onClick={() => switchTo(k)}
              className={cn(
                "flex-1 px-2 py-2 text-sm font-semibold rounded-lg",
                period === k ? "bg-white text-accent shadow-sm" : "text-muted"
              )}
            >
              {l}
            </button>
          ))}
        </div>
        <button
          onClick={makeCurrent}
          disabled={making}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-border bg-white text-sm font-medium text-accent disabled:opacity-60"
        >
          {making ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          {making ? "Adriana রিপোর্ট লিখছে..." : period === "month" ? "এই মাসের এখন পর্যন্ত রিপোর্ট দেখাও" : "এই সপ্তাহের এখন পর্যন্ত রিপোর্ট দেখাও"}
        </button>
        {note && <p className="text-sm text-muted text-center">{note}</p>}

        {reports === null ? (
          <p className="text-center text-sm text-muted py-10">লোড হচ্ছে...</p>
        ) : reports.length === 0 ? (
          <div className="bg-white border border-border rounded-xl p-8 text-center space-y-2">
            <FileText className="w-8 h-8 text-muted mx-auto" />
            <p className="text-sm text-muted">
              এখনো কোনো রিপোর্ট নেই। {period === "month" ? "প্রথম মাসিক রিপোর্ট আসবে মাসের ১ তারিখে।" : "প্রথম রিপোর্ট আসবে রবিবার সকালে।"}
            </p>
          </div>
        ) : (
          reports.map((r) => (
            <ReportCard key={r.id} r={r} period={period} open={openId === r.id} onToggle={() => setOpenId(openId === r.id ? null : r.id)} />
          ))
        )}
      </div>
    </div>
  );
}
