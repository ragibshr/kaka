"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Sun, BookOpen } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ChatBubble, type UiMessage } from "@/components/chat/chat-bubble";

interface DayGroup {
  day: string; // YYYY-MM-DD (device local)
  messages: UiMessage[];
  digest?: string | null;
  briefing?: string | null;
}

const PAGE_DAYS = 7;

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function dayTitle(day: string): string {
  const today = ymd(new Date());
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (day === today) return "আজ";
  if (day === ymd(y)) return "গতকাল";
  return new Date(`${day}T12:00:00`).toLocaleDateString("bn-BD", { weekday: "long", day: "numeric", month: "long" });
}

export default function HistoryPage() {
  const [groups, setGroups] = useState<DayGroup[]>([]);
  const [before, setBefore] = useState<string | null>(null); // load messages older than this
  const [loading, setLoading] = useState(true);
  const [done, setDone] = useState(false);

  const loadMore = async () => {
    setLoading(true);
    const supabase = createClient();
    let q = supabase
      .from("messages")
      .select("id, role, content, provider, created_at")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(400);
    if (before) q = q.lt("created_at", before);
    const { data } = await q;
    const rows = data ?? [];

    // keep whole days only: at most PAGE_DAYS distinct days per page
    const byDay = new Map<string, UiMessage[]>();
    let lastIncluded: string | null = null;
    for (const m of rows) {
      const day = ymd(new Date(m.created_at));
      if (!byDay.has(day) && byDay.size >= PAGE_DAYS) break;
      if (!byDay.has(day)) byDay.set(day, []);
      byDay.get(day)!.push({
        id: m.id,
        role: m.role,
        content: m.content,
        provider: m.provider,
        timestamp: new Date(m.created_at),
      });
      lastIncluded = m.created_at;
    }
    const days = [...byDay.keys()];
    const { data: notes } = days.length
      ? await supabase.from("daily_notes").select("day, digest, briefing").in("day", days)
      : { data: [] as { day: string; digest: string | null; briefing: string | null }[] };
    const noteMap = new Map((notes ?? []).map((n) => [n.day, n]));

    setGroups((g) => [
      ...g,
      ...days.map((day) => ({
        day,
        messages: byDay.get(day)!.reverse(),
        digest: noteMap.get(day)?.digest,
        briefing: noteMap.get(day)?.briefing,
      })),
    ]);
    setBefore(lastIncluded);
    if (rows.length === 0 || days.length < PAGE_DAYS) setDone(true);
    setLoading(false);
  };

  useEffect(() => {
    void loadMore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex flex-col h-full">
      <header className="flex items-center gap-3 px-4 py-3 border-b border-border bg-white/95 backdrop-blur-md sticky top-0 z-40">
        <Link href="/chat" className="w-10 h-10 rounded-full flex items-center justify-center text-muted hover:text-foreground hover:bg-surface">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-base font-semibold text-foreground">আগের কথোপকথন</h1>
          <p className="text-xs text-muted">দিন অনুযায়ী, নতুন থেকে পুরনো</p>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-6 space-y-8 pb-28 md:pb-8">
        {groups.map((g) => (
          <section key={g.day} className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-border" />
              <span className="text-xs font-semibold text-muted">{dayTitle(g.day)}</span>
              <div className="h-px flex-1 bg-border" />
            </div>

            {g.digest && (
              <div className="bg-surface border border-border rounded-xl px-4 py-3 text-sm text-foreground">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-muted mb-1">
                  <BookOpen className="w-3.5 h-3.5" /> দিনের সারাংশ
                </div>
                {g.digest}
              </div>
            )}
            {g.briefing && (
              <details className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm">
                <summary className="cursor-pointer text-xs font-semibold text-amber-800 inline-flex items-center gap-1.5">
                  <Sun className="w-3.5 h-3.5" /> সকালের ব্রিফিং
                </summary>
                <p className="mt-2 whitespace-pre-wrap text-foreground">{g.briefing}</p>
              </details>
            )}

            {g.messages.map((m) => (
              <ChatBubble key={m.id} message={m} />
            ))}
          </section>
        ))}

        {loading ? (
          <div className="flex justify-center py-6 text-muted">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        ) : groups.length === 0 ? (
          <p className="text-center text-sm text-muted py-10">এখনো কোনো কথোপকথন নেই।</p>
        ) : !done ? (
          <div className="flex justify-center">
            <button onClick={loadMore} className="text-sm text-accent font-medium px-4 py-2 rounded-full border border-border bg-white">
              আরও পুরনো দেখাও
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
