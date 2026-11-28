"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Send, Mic, Sparkles, Loader2, History, Sun, FileText, Square, Headphones } from "lucide-react";
import { listen, recognitionSupported, speak, stopSpeaking, MIC_ERRORS } from "@/lib/voice";
import { getSettings, DEFAULT_SETTINGS, type UserSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";
import { ChatBubble, type ChatChip, type UiMessage } from "@/components/chat/chat-bubble";
import { ChatHeader } from "@/components/chat/chat-header";
import { createClient } from "@/lib/supabase/client";
import { CATEGORY_BN, discardEntry, reopenTask } from "@/lib/entries";
import type { ChatApiResponse } from "@/ai/types";

const welcomeMessage: UiMessage = {
  id: "welcome",
  role: "assistant",
  content:
    "হ্যালো! 👋 আমি Adriana — তোমার পার্সোনাল সেক্রেটারি। দিনের যেকোনো কথা আমাকে বলো — খরচ, খাবার, কাজ, ধার, করণীয় — আমি গুছিয়ে রাখবো।",
  timestamp: new Date(),
};

/** A pause longer than this starts a new chat session (same rule as the server). */
const SESSION_GAP_HOURS = 3;

const quickChips = ["আজকের সারাংশ", "কত খরচ হলো আজ?", "আজ কী কী কাজ বাকি?"];

const timeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Dubai";
  } catch {
    return "Asia/Dubai";
  }
};

export default function ChatPage() {
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [hasHistory, setHasHistory] = useState(false);
  // undefined = still loading, null = no briefing today
  const [briefing, setBriefing] = useState<string | null | undefined>(undefined);
  const [newReport, setNewReport] = useState(false);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const router = useRouter();
  const pendingOpen = useRef<string | null>(null);

  // ── voice ──
  const [listening, setListening] = useState(false);
  const [convo, setConvo] = useState(false);
  const [voiceMsg, setVoiceMsg] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [micOk, setMicOk] = useState(false);
  const convoRef = useRef(false);
  const stopRef = useRef<(() => void) | null>(null);
  const settingsRef = useRef<UserSettings>(DEFAULT_SETTINGS);
  const sendRef = useRef<(text: string, mode?: "text" | "voice") => Promise<string | null>>(async () => null);

  useEffect(() => {
    setMicOk(recognitionSupported());
    getSettings(createClient())
      .then((s) => (settingsRef.current = s))
      .catch(() => {});
    return () => {
      stopRef.current?.();
      stopSpeaking();
    };
  }, []);

  const startListening = useCallback(() => {
    if (!recognitionSupported()) {
      setVoiceMsg("এই ব্রাউজারে ভয়েস চলে না — Chrome বা ইনস্টল করা অ্যাপ থেকে খোলো।");
      return;
    }
    stopSpeaking();
    setSpeakingId(null);
    setVoiceMsg(null);
    setListening(true);
    const session = listen({
      lang: "bn-BD",
      onPartial: (t) => setInput(t),
      onError: (code) => {
        setVoiceMsg(MIC_ERRORS[code] ?? "ভয়েস বুঝতে সমস্যা হলো, আবার চেষ্টা করো।");
        convoRef.current = false;
        setConvo(false);
      },
    });
    stopRef.current = session.stop;
    session.done.then(async (text) => {
      stopRef.current = null;
      setListening(false);
      if (!text) {
        // silence ends conversation mode
        if (convoRef.current) {
          convoRef.current = false;
          setConvo(false);
          setVoiceMsg("কিছু শুনিনি — কথোপকথন বন্ধ করলাম।");
        }
        setInput("");
        return;
      }
      const reply = await sendRef.current(text, "voice");
      if (!reply) return;
      const s = settingsRef.current;
      if (s.voice_enabled || convoRef.current) {
        setSpeakingId("last");
        const how = await speak(reply, s.voice_rate, s.voice_source);
        setSpeakingId(null);
        if (how === "failed" && !convoRef.current) setVoiceMsg("এই ফোনে Adriana-র কণ্ঠ চালানো গেল না।");
      }
      if (pendingOpen.current) {
        const href = pendingOpen.current;
        pendingOpen.current = null;
        convoRef.current = false;
        setConvo(false);
        router.push(href);
        return;
      }
      if (convoRef.current) startListeningRef.current();
    });
  }, []);
  const startListeningRef = useRef(startListening);
  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  const toggleMic = () => {
    if (listening) {
      stopRef.current?.();
      return;
    }
    startListening();
  };

  const toggleConvo = () => {
    const next = !convoRef.current;
    convoRef.current = next;
    setConvo(next);
    if (next) {
      if (!listening) startListening();
    } else {
      stopRef.current?.();
      stopSpeaking();
      setSpeakingId(null);
    }
  };

  const speakMessage = async (m: UiMessage) => {
    if (speakingId === m.id) {
      stopSpeaking();
      setSpeakingId(null);
      return;
    }
    setSpeakingId(m.id);
    const how = await speak(m.content, settingsRef.current.voice_rate, settingsRef.current.voice_source);
    setSpeakingId((cur) => (cur === m.id ? null : cur));
    if (how === "failed") setVoiceMsg("এই ফোনে Adriana-র কণ্ঠ চালানো গেল না।");
  };

  // Show only the current session: walk back from the newest message and stop at the
  // first gap longer than SESSION_GAP_HOURS (older chat lives on the history page).
  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data: rows } = await supabase
        .from("messages")
        .select("id, role, content, provider, created_at")
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(60);
      const session: NonNullable<typeof rows> = [];
      let prev = Date.now();
      for (const m of rows ?? []) {
        const t = Date.parse(m.created_at);
        if ((prev - t) / 3_600_000 > SESSION_GAP_HOURS) break;
        session.push(m);
        prev = t;
      }
      const list = session.reverse();
      const userIds = list.filter((m) => m.role === "user").map((m) => m.id);
      const chipsByMsg: Record<string, UiMessage["chips"]> = {};
      if (userIds.length) {
        const { data: entries } = await supabase
          .from("entries")
          .select("id, category, source_message_id")
          .in("source_message_id", userIds)
          .is("deleted_at", null);
        for (const e of entries ?? []) {
          const key = e.source_message_id as string;
          (chipsByMsg[key] ??= []).push({ entryId: e.id, label: CATEGORY_BN[e.category] ?? e.category });
        }
      }
      setMessages(
        list.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          provider: m.provider,
          timestamp: new Date(m.created_at),
          chips: chipsByMsg[m.id],
        }))
      );
      setHasHistory((rows?.length ?? 0) > list.length);
      setHistoryLoaded(true);
    })();

    // Morning briefing (created on the first open of the day)
    fetch("/api/briefing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ timeZone: timeZone() }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setBriefing(d?.briefing ?? null))
      .catch(() => setBriefing(null))
      .finally(() => {
        // Once a day: write last week's report if it is due (normally Sunday morning)
        const key = `kaka-weekly-check-${new Date().toDateString()}`;
        try {
          if (localStorage.getItem(key)) return;
          localStorage.setItem(key, "1");
        } catch {
          /* storage unavailable — just check */
        }
        fetch("/api/weekly-report", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ timeZone: timeZone(), mode: "auto" }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => d?.created && setNewReport(true))
          .catch(() => null)
          .finally(() => {
            // and last month's report on the first days of a month
            if (new Date().getDate() > 7) return;
            fetch("/api/monthly-report", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ timeZone: timeZone(), mode: "auto" }),
            })
              .then((r) => (r.ok ? r.json() : null))
              .then((d) => d?.created && setNewReport(true))
              .catch(() => null);
          });
      });
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  const sendText = useCallback(
    async (raw: string, mode: "text" | "voice" = "text"): Promise<string | null> => {
      const text = raw.trim();
      if (!text || isLoading) return null;
      const tempId = `local-${crypto.randomUUID()}`;
      setMessages((prev) => [...prev, { id: tempId, role: "user", content: text, timestamp: new Date() }]);
      setInput("");
      setIsLoading(true);

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, timeZone: timeZone(), inputMode: mode }),
        });
        if (res.status === 401) {
          window.location.href = "/auth";
          return null;
        }
        const data = (await res.json()) as ChatApiResponse;
        setMessages((prev) => [
          ...prev.map((m) =>
            m.id === tempId
              ? {
                  ...m,
                  id: data.userMessageId ?? tempId,
                  chips: data.saved?.map((s) => ({ entryId: s.entryId, label: s.label, reopenTaskId: s.reopenTaskId })),
                }
              : m
          ),
          {
            id: data.assistantMessageId ?? `local-${crypto.randomUUID()}`,
            role: "assistant",
            content: data.reply ?? data.error ?? "কিছু একটা সমস্যা হয়েছে।",
            provider: data.model,
            timestamp: new Date(),
            failed: !res.ok,
          },
        ]);
        if (res.ok && data.open) {
          if (mode === "voice") pendingOpen.current = data.open.href;
          else {
            const href = data.open.href;
            setTimeout(() => router.push(href), 1300);
          }
        }
        return res.ok && data.reply ? data.reply : null;
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: `local-${crypto.randomUUID()}`,
            role: "assistant",
            content: "ইন্টারনেট সংযোগে সমস্যা। আবার চেষ্টা করো।",
            timestamp: new Date(),
            failed: true,
          },
        ]);
        return null;
      } finally {
        setIsLoading(false);
        if (mode === "text") inputRef.current?.focus();
      }
    },
    [isLoading, router]
  );
  useEffect(() => {
    sendRef.current = sendText;
  }, [sendText]);

  const handleUndo = useCallback(async (chip: ChatChip) => {
    const entryId = chip.entryId;
    try {
      if (chip.reopenTaskId) await reopenTask(createClient(), chip.reopenTaskId);
      else await discardEntry(createClient(), entryId);
      setMessages((prev) =>
        prev.map((m) =>
          m.chips?.some((c) => c.entryId === entryId)
            ? { ...m, chips: m.chips.map((c) => (c.entryId === entryId ? { ...c, undone: true } : c)) }
            : m
        )
      );
    } catch {
      alert("বাতিল করা গেল না, আবার চেষ্টা করো।");
    }
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendText(input);
    }
  };

  const shown =
    historyLoaded && messages.length === 0 && briefing === null ? [welcomeMessage] : messages;

  return (
    <div className="flex flex-col h-full">
      <ChatHeader />

      <div className="flex-1 overflow-y-auto px-4 py-6 space-y-4 pb-6">
        {hasHistory && (
          <div className="flex justify-center">
            <Link
              href="/history"
              className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-accent px-3 py-1.5 rounded-full border border-border bg-white"
            >
              <History className="w-3.5 h-3.5" /> আগের কথোপকথন
            </Link>
          </div>
        )}

        {/* Morning briefing */}
        {briefing === undefined && (
          <div className="flex items-center gap-2 text-xs text-muted bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 max-w-[85%] md:max-w-[65%]">
            <Loader2 className="w-4 h-4 animate-spin text-amber-600" /> Adriana আজকের ব্রিফিং দেখছে...
          </div>
        )}
        {briefing && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 max-w-[90%] md:max-w-[70%]">
            <div className="flex items-center gap-2 mb-2 text-xs font-semibold text-amber-800">
              <Sun className="w-4 h-4" /> সকালের ব্রিফিং
            </div>
            <p className="text-[15px] text-foreground whitespace-pre-wrap" style={{ lineHeight: "1.65" }}>
              {briefing}
            </p>
          </div>
        )}

        {newReport && (
          <Link
            href="/reports"
            className="flex items-center gap-3 bg-blue-50 border border-blue-200 rounded-2xl px-4 py-3 max-w-[90%] md:max-w-[70%]"
          >
            <FileText className="w-5 h-5 text-blue-700 shrink-0" />
            <span className="text-sm text-foreground">
              <strong>গত সপ্তাহের রিপোর্ট তৈরি হয়েছে।</strong> দেখতে এখানে চাপো →
            </span>
          </Link>
        )}

        {!historyLoaded && (
          <div className="flex justify-center py-10 text-muted">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        )}
        {shown.map((msg) => (
          <ChatBubble
            key={msg.id}
            message={msg}
            onUndo={handleUndo}
            onSpeak={msg.role === "assistant" && msg.id !== "welcome" ? () => speakMessage(msg) : undefined}
            speaking={speakingId === msg.id}
          />
        ))}

        {isLoading && (
          <div className="flex items-start gap-3 max-w-[85%]">
            <div className="w-8 h-8 rounded-full bg-accent flex items-center justify-center flex-shrink-0">
              <span className="text-white text-sm font-bold">A</span>
            </div>
            <div className="bg-kaka-bubble rounded-2xl rounded-tl-md px-4 py-3">
              <div className="flex gap-1">
                <span className="w-2 h-2 bg-muted rounded-full animate-bounce [animation-delay:0ms]" />
                <span className="w-2 h-2 bg-muted rounded-full animate-bounce [animation-delay:150ms]" />
                <span className="w-2 h-2 bg-muted rounded-full animate-bounce [animation-delay:300ms]" />
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {historyLoaded && messages.length <= 1 && (
        <div className="px-4 pb-2 flex gap-2 flex-wrap">
          {quickChips.map((chip) => (
            <button
              key={chip}
              onClick={() => sendText(chip)}
              className="px-3 py-2 text-sm bg-accent-light text-accent rounded-full hover:bg-accent hover:text-white transition-all"
            >
              <Sparkles className="w-3 h-3 inline mr-1" />
              {chip}
            </button>
          ))}
        </div>
      )}

      <div className="border-t border-border bg-white p-3">
        {(listening || voiceMsg || convo) && (
          <p className="max-w-3xl mx-auto text-xs mb-2 text-muted">
            {listening ? "🎙️ শুনছি... কথা শেষ হলে নিজে থেকে পাঠাবো" : voiceMsg ?? (convo ? "🎧 কথোপকথন চালু" : "")}
          </p>
        )}
        <div className="flex items-end gap-2 max-w-3xl mx-auto">
          <div className="flex-1 relative">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={listening ? "শুনছি..." : "তোমার কথা লেখো বা 🎙️ চাপো..."}
              rows={1}
              className={cn(
                "w-full resize-none rounded-2xl border border-border bg-surface px-4 py-3",
                "text-foreground placeholder:text-muted",
                "focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent",
                "max-h-32 min-h-[48px] text-[16px]"
              )}
              style={{ lineHeight: "1.5" }}
            />
          </div>

          {micOk && (
            <button
              onClick={toggleConvo}
              title={convo ? "কথোপকথন বন্ধ করো" : "কথোপকথন মোড — হাত না লাগিয়ে কথা বলো"}
              className={cn(
                "w-11 h-11 rounded-full border flex items-center justify-center",
                convo ? "bg-amber-500 border-amber-500 text-white" : "bg-surface border-border text-muted"
              )}
            >
              <Headphones className="w-5 h-5" />
            </button>
          )}
          <button
            onClick={toggleMic}
            disabled={isLoading && !listening}
            title={listening ? "থামাও" : "বাংলায় বলো"}
            className={cn(
              "w-11 h-11 rounded-full flex items-center justify-center transition-all",
              listening ? "bg-red-500 text-white animate-pulse" : "bg-surface border border-border text-foreground"
            )}
          >
            {listening ? <Square className="w-4 h-4" /> : <Mic className="w-5 h-5" />}
          </button>

          <button
            onClick={() => sendText(input)}
            disabled={!input.trim() || isLoading}
            className={cn(
              "w-11 h-11 rounded-full flex items-center justify-center transition-all",
              input.trim() && !isLoading
                ? "bg-accent text-white hover:bg-accent-hover shadow-md"
                : "bg-surface-2 text-muted cursor-not-allowed"
            )}
          >
            <Send className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
