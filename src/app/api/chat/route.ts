import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { generate } from "@/ai/gemini";
import { extractItems, saveItems } from "@/ai/extract";
import { getSettings } from "@/lib/settings";
import { checkBudgetAlerts } from "@/lib/budget-alerts";
import { sectionToOpen } from "@/lib/sections";
import { buildChatSystemPrompt } from "@/ai/prompts";
import { buildTodaySummary } from "@/lib/summary";
import { logApiCall, logGeneration } from "@/lib/logger";
import { isValidTimeZone, localIso, dayBounds } from "@/lib/time";
import { recentDigests, briefingDay } from "@/lib/daily";
import type { ChatApiResponse, ChatMessage } from "@/ai/types";

const Body = z.object({
  text: z.string().trim().min(1).max(4000),
  timeZone: z.string().optional(),
  inputMode: z.enum(["text", "voice"]).optional(),
});

/** A pause longer than this starts a fresh conversation for the model. */
const SESSION_GAP_HOURS = 3;

/** "Thu 27 Nov 2026, 19:33" in the user's timezone */
function stamp(iso: string, timeZone: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const { supabase, user } = auth;

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "text দরকার" }, { status: 400 });
  }
  const { text, inputMode = "text" } = parsed.data;
  const timeZone = isValidTimeZone(parsed.data.timeZone) ? parsed.data.timeZone : "Asia/Dubai";
  // One running conversation per user for now
  const conversationId = user.id;

  // 1. Store the user's message
  const { data: userMsg } = await supabase
    .from("messages")
    .insert({ conversation_id: conversationId, role: "user", content: text, input_mode: inputMode })
    .select("id")
    .single();

  // 2. Extract facts and save them
  let saved: ChatApiResponse["saved"] = [];
  let clarify: string[] = [];
  let extractFailed = false;
  let budgetAlerts: string[] = [];
  try {
    const [{ data: openTasks }, { data: projects }, settings] = await Promise.all([
      supabase
        .from("tasks")
        .select("id, title, due_date")
        .eq("status", "open")
        .is("deleted_at", null)
        .order("due_date", { ascending: true, nullsFirst: false })
        .limit(40),
      supabase.from("projects").select("id, name").eq("status", "active").is("deleted_at", null),
      getSettings(supabase),
    ]);
    const ex = await extractItems(text, timeZone, openTasks ?? [], projects ?? []);
    await logGeneration(supabase, "extract", ex);
    const res = await saveItems(supabase, ex.items, {
      rawText: text,
      sourceMessageId: userMsg?.id ?? null,
      timeZone,
      openTasks: openTasks ?? [],
      projects: projects ?? [],
      settings,
    });
    saved = res.saved;
    clarify = res.clarify;
    if (saved.some((x) => x.category === "টাকা" || x.category === "খাবার")) {
      budgetAlerts = await checkBudgetAlerts(supabase, timeZone).catch(() => []);
    }
  } catch (err) {
    extractFailed = true;
    await logApiCall(supabase, { provider: "gemini", endpoint: "extract", status: 500, latencyMs: 0, error: (err as Error).message });
  }

  // Does he want to see a part of the app? The app opens it after the reply.
  const opening = sectionToOpen(text, saved.length > 0);

  // 3. Build context and reply
  try {
    const todayStart = dayBounds(timeZone).start;
    const [history, memories, todaySummary, recentDays, todayMsgs, todayNote] = await Promise.all([
      supabase
        .from("messages")
        .select("role, content, created_at")
        .eq("conversation_id", conversationId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(21),
      supabase
        .from("memories")
        .select("content")
        .eq("status", "approved")
        .is("deleted_at", null)
        .order("pinned", { ascending: false })
        .order("importance", { ascending: false })
        .limit(30),
      buildTodaySummary(supabase, timeZone),
      recentDigests(supabase, timeZone),
      supabase
        .from("messages")
        .select("content, created_at")
        .eq("role", "user")
        .is("deleted_at", null)
        .gte("created_at", todayStart)
        .order("created_at", { ascending: true })
        .limit(40),
      supabase.from("daily_notes").select("briefing").eq("day", briefingDay(timeZone)).maybeSingle(),
    ]);

    // Only the current "session" goes to the model as chat turns: walk back from the
    // newest message and stop at the first gap longer than SESSION_GAP_HOURS.
    // Older chat is NOT the present — the model must not assume he is still at home, etc.
    const rows = (history.data ?? []).slice(); // newest first
    const session: typeof rows = [];
    for (let i = 0; i < rows.length; i++) {
      if (i > 0) {
        const gapH = (Date.parse(rows[i - 1].created_at) - Date.parse(rows[i].created_at)) / 3_600_000;
        if (gapH > SESSION_GAP_HOURS) break;
      }
      session.push(rows[i]);
    }
    const previous = rows[session.length]; // last message before this session, if any
    const hoursSincePrevious = previous
      ? (Date.now() - Date.parse(previous.created_at)) / 3_600_000
      : null;

    const messages: ChatMessage[] = session.reverse().map((m) => ({
      role: m.role as ChatMessage["role"],
      // Stamp user turns with their local send time so "now" is never confused with earlier
      content: m.role === "user" ? `[sent ${stamp(m.created_at, timeZone)}] ${m.content}` : m.content,
    }));
    // Gemini needs the conversation to start with a user turn
    while (messages.length && messages[0].role !== "user") messages.shift();
    if (!messages.length) messages.push({ role: "user", content: `[sent ${stamp(new Date().toISOString(), timeZone)}] ${text}` });

    // Today's messages from before this session (the session itself is sent as chat turns)
    const sessionStart = session.length ? Date.parse(session[0].created_at) : Date.now();
    const earlierToday = (todayMsgs.data ?? [])
      .filter((m) => Date.parse(m.created_at) < sessionStart)
      .map((m) => `[${stamp(m.created_at, timeZone).split(", ").pop()}] ${m.content}`);

    const system = buildChatSystemPrompt({
      memories: (memories.data ?? []).map((m) => m.content),
      todaySummary,
      saved: saved.map((s) => s.label),
      clarify,
      extractFailed,
      now: localIso(timeZone),
      nowReadable: stamp(new Date().toISOString(), timeZone),
      hoursSincePrevious,
      recentDays,
      earlierToday,
      briefing: todayNote.data?.briefing ?? null,
      budgetAlerts,
      opening: opening?.label ?? null,
    });

    const reply = await generate({ system, messages });
    await logGeneration(supabase, "chat", reply);

    const { data: botMsg } = await supabase
      .from("messages")
      .insert({ conversation_id: conversationId, role: "assistant", content: reply.text, provider: reply.model })
      .select("id")
      .single();

    const body: ChatApiResponse = {
      reply: reply.text,
      model: reply.model,
      saved,
      userMessageId: userMsg?.id,
      assistantMessageId: botMsg?.id,
      open: opening ? { href: opening.href, label: opening.label } : undefined,
    };
    return NextResponse.json(body);
  } catch (err) {
    const message = (err as Error).message;
    await logApiCall(supabase, { provider: "gemini", endpoint: "chat", status: 500, latencyMs: 0, error: message });
    const body: ChatApiResponse = {
      reply: saved.length
        ? `${saved.map((s) => s.label).join(", ")} সেভ করেছি, কিন্তু উত্তর দিতে সমস্যা হলো। একটু পরে আবার বলো।`
        : "দুঃখিত, এই মুহূর্তে AI-এর সাথে সংযোগ হচ্ছে না। একটু পরে আবার চেষ্টা করো।",
      saved,
      userMessageId: userMsg?.id,
      error: message,
    };
    return NextResponse.json(body, { status: 502 });
  }
}
