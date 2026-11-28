"use client";

import { useState, useEffect } from "react";
import {
  Database,
  Cpu,
  Globe,
  Download,
  LogOut,
  CheckCircle2,
  XCircle,
  RefreshCw,
  User,
  SlidersHorizontal,
  Trash2,
  Save,
  Bell,
  Lock,
} from "lucide-react";
import { pinRecord, validPin, writePinCache } from "@/lib/pin";
import { enablePush, disablePush, currentSubscription, notificationPermission } from "@/lib/pwa";
import { getSettings, saveSettings, DEFAULT_SETTINGS, WIPE_TABLES, type UserSettings } from "@/lib/settings";
import { CURRENCIES } from "@/lib/forms";
import { inputCls } from "@/components/entries/entry-form";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";

type Health = {
  database: { ok: boolean; messageCount: number; error?: string };
  gemini: { ok: boolean; model?: string; latencyMs?: number; error?: string };
  models: { primary: string; fallback: string };
};

const EXPORT_TABLES = [
  "messages",
  "entries",
  "work_logs",
  "food_logs",
  "finance_logs",
  "debts",
  "debt_settlements",
  "health_logs",
  "social_logs",
  "career_logs",
  "memories",
  "insights",
  "tasks",
  "daily_notes",
  "budgets",
  "projects",
  "goals",
  "goal_checkins",
  "user_settings",
] as const;

function StatusPill({ ok, label }: { ok: boolean | null; label: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border",
        ok === null && "bg-surface text-muted border-border",
        ok === true && "bg-emerald-50 text-success border-emerald-200",
        ok === false && "bg-red-50 text-danger border-red-200"
      )}
    >
      {ok === true && <CheckCircle2 className="w-3.5 h-3.5" />}
      {ok === false && <XCircle className="w-3.5 h-3.5" />}
      {label}
    </span>
  );
}

function Section({
  icon: Icon,
  title,
  subtitle,
  right,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  subtitle: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-white border border-border rounded-xl p-5 md:p-6 shadow-sm">
      <div className="flex items-center justify-between gap-3 pb-4 border-b border-border mb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-accent-light text-accent flex items-center justify-center">
            <Icon className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base md:text-lg font-semibold text-foreground">{title}</h2>
            <p className="text-xs text-muted">{subtitle}</p>
          </div>
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

export default function SettingsPage() {
  const [email, setEmail] = useState<string | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [testing, setTesting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [timeZone, setTimeZone] = useState("");
  const [prefs, setPrefs] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [prefsSaved, setPrefsSaved] = useState<string | null>(null);
  const [wiping, setWiping] = useState(false);
  const [pushState, setPushState] = useState<"on" | "off" | "blocked" | "unsupported" | "...">("...");
  const [pushMsg, setPushMsg] = useState<string | null>(null);
  const [pin1, setPin1] = useState("");
  const [pin2, setPin2] = useState("");
  const [pinMsg, setPinMsg] = useState<string | null>(null);

  const savePin = async (remove = false) => {
    setPinMsg(null);
    const supabase = createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return;
    let record: string | null = null;
    if (!remove) {
      if (!validPin(pin1)) return setPinMsg("PIN ৪ থেকে ৬ সংখ্যার হতে হবে");
      if (pin1 !== pin2) return setPinMsg("দুইবার একই PIN লেখো");
      record = await pinRecord(pin1, data.user.id);
    } else if (!confirm("PIN লক বন্ধ করবে?")) return;
    try {
      await saveSettings(supabase, { pin_hash: record, pin_lock_minutes: prefs.pin_lock_minutes });
      writePinCache({ userId: data.user.id, hash: record, minutes: prefs.pin_lock_minutes });
      try {
        sessionStorage.setItem("kaka-unlocked-at", String(Date.now()));
      } catch {}
      setPrefs({ ...prefs, pin_hash: record });
      setPin1("");
      setPin2("");
      setPinMsg(record ? "PIN চালু হয়েছে ✓" : "PIN বন্ধ করা হলো");
    } catch {
      setPinMsg("সেভ হয়নি, আবার চেষ্টা করো");
    }
  };

  const refreshPush = async () => {
    const perm = notificationPermission();
    if (perm === "unsupported") return setPushState("unsupported");
    if (perm === "denied") return setPushState("blocked");
    setPushState(perm === "granted" && (await currentSubscription()) ? "on" : "off");
  };
  useEffect(() => {
    void refreshPush();
  }, []);

  useEffect(() => {
    getSettings(createClient()).then(setPrefs).catch(() => {});
  }, []);

  const savePrefs = async () => {
    setPrefsSaved(null);
    try {
      await saveSettings(createClient(), {
        timezone: timeZone || prefs.timezone,
        currency: prefs.currency,
        reminder_time: prefs.reminder_time,
        reminder_minutes_before: prefs.reminder_minutes_before,
        voice_enabled: prefs.voice_enabled,
        voice_rate: prefs.voice_rate,
        voice_source: prefs.voice_source,
      });
      setPrefsSaved("সেভ হয়েছে ✓");
    } catch {
      setPrefsSaved("সেভ হয়নি, আবার চেষ্টা করো");
    }
  };

  const handleWipe = async () => {
    if (!confirm("সব ডেটা (চ্যাট, এন্ট্রি, টাস্ক, ধার, বাজেট, লক্ষ্য, রিপোর্ট) চিরতরে মুছে যাবে। অ্যাকাউন্ট আর সেটিংস থাকবে। চালিয়ে যাবে?"))
      return;
    const typed = prompt('নিশ্চিত হতে বড় হাতে লেখো: DELETE');
    if (typed?.trim() !== "DELETE") return alert("মোছা বাতিল হলো।");
    setWiping(true);
    const supabase = createClient();
    const { data: u } = await supabase.auth.getUser();
    const failed: string[] = [];
    for (const t of WIPE_TABLES) {
      const { error } = await supabase.from(t).delete().eq("user_id", u.user!.id);
      if (error) failed.push(t);
    }
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("kaka"))
        .forEach((k) => localStorage.removeItem(k));
    } catch {}
    setWiping(false);
    if (failed.length) alert(`কিছু অংশ মোছা যায়নি: ${failed.join(", ")}`);
    else {
      alert("সব মুছে গেছে। এখন নতুন করে শুরু করো।");
      window.location.href = "/";
    }
  };

  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => setEmail(data.user?.email ?? null));
    try {
      setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    } catch {
      setTimeZone("Asia/Dubai");
    }
  }, []);

  const runTest = async () => {
    setTesting(true);
    try {
      const res = await fetch("/api/health");
      if (res.ok) setHealth(await res.json());
    } finally {
      setTesting(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const supabase = createClient();
      const out: Record<string, unknown[]> = {};
      for (const t of EXPORT_TABLES) {
        const { data } = await supabase.from(t).select("*").is("deleted_at", null).limit(10000);
        out[t] = data ?? [];
      }
      const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ...out }, null, 2)], {
        type: "application/json",
      });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `kaka-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    } finally {
      setExporting(false);
    }
  };

  const handleLogout = async () => {
    if (!confirm("লগআউট করবে?")) return;
    await createClient().auth.signOut();
    window.location.href = "/auth";
  };

  return (
    <div className="flex-1 overflow-y-auto bg-surface/30 pb-20 md:pb-8">
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-border px-4 py-4 md:px-8">
        <div className="max-w-4xl mx-auto">
          <h1 className="text-xl md:text-2xl font-bold text-foreground">সেটিংস</h1>
          <p className="text-xs md:text-sm text-muted">অ্যাকাউন্ট, সংযোগ আর তোমার ডেটা</p>
        </div>
      </div>

      <div className="max-w-4xl mx-auto p-4 md:p-8 space-y-6">
        <Section icon={User} title="অ্যাকাউন্ট" subtitle="যে অ্যাকাউন্টে লগইন করা আছে">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-foreground font-mono">{email ?? "..."}</span>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-red-200 text-danger hover:bg-red-50 text-sm font-medium"
            >
              <LogOut className="w-4 h-4" /> লগআউট
            </button>
          </div>
        </Section>

        <Section
          icon={Cpu}
          title="সংযোগ পরীক্ষা"
          subtitle="ডাটাবেজ (Supabase) আর AI (Gemini) সত্যিই কাজ করছে কিনা দেখো"
          right={
            <button
              onClick={runTest}
              disabled={testing}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-accent text-white hover:bg-accent-hover text-sm font-medium disabled:opacity-60"
            >
              <RefreshCw className={cn("w-4 h-4", testing && "animate-spin")} />
              {testing ? "পরীক্ষা চলছে..." : "পরীক্ষা করো"}
            </button>
          }
        >
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-foreground">
                <Database className="w-4 h-4 text-muted" /> Supabase ডাটাবেজ
              </span>
              <StatusPill
                ok={health ? health.database.ok : null}
                label={health ? (health.database.ok ? `ঠিক আছে · ${health.database.messageCount}টি মেসেজ` : "সমস্যা") : "পরীক্ষা হয়নি"}
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-foreground">
                <Cpu className="w-4 h-4 text-muted" /> Gemini AI
              </span>
              <StatusPill
                ok={health ? health.gemini.ok : null}
                label={
                  health
                    ? health.gemini.ok
                      ? `${health.gemini.model} · ${health.gemini.latencyMs}ms`
                      : "সমস্যা"
                    : "পরীক্ষা হয়নি"
                }
              />
            </div>
            {health && !health.gemini.ok && health.gemini.error && (
              <p className="text-xs text-danger bg-red-50 border border-red-200 rounded-lg p-3 font-mono break-all">
                {health.gemini.error}
              </p>
            )}
            {health && !health.database.ok && health.database.error && (
              <p className="text-xs text-danger bg-red-50 border border-red-200 rounded-lg p-3 font-mono break-all">
                {health.database.error}
              </p>
            )}
            {health && (
              <p className="text-xs text-muted">
                মডেল: {health.models.primary} (ব্যাকআপ: {health.models.fallback}) — বদলাতে .env.local-এ GEMINI_MODEL
                সেট করো।
              </p>
            )}
          </div>
        </Section>

        <Section icon={Globe} title="অঞ্চল" subtitle="সময় হিসাবের জন্য ফোন/ব্রাউজারের টাইমজোন ব্যবহার হয়">
          <p className="text-sm text-foreground">
            টাইমজোন: <span className="font-mono">{timeZone || "..."}</span> · ডিফল্ট মুদ্রা: {prefs.currency}
          </p>
        </Section>

        <Section icon={Bell} title="নোটিফিকেশন" subtitle="টাস্ক রিমাইন্ডার আর বাজেট সতর্কতা এই ফোনে আসবে">
          <div className="space-y-3 text-sm">
            <p>
              অবস্থা:{" "}
              <strong>
                {pushState === "on"
                  ? "চালু ✓"
                  : pushState === "off"
                    ? "বন্ধ"
                    : pushState === "blocked"
                      ? "ফোনের সেটিংসে ব্লক করা (Settings → Apps → Kaka → Notifications থেকে চালু করো)"
                      : pushState === "unsupported"
                        ? "এই ব্রাউজারে চলে না — অ্যাপটা ইনস্টল করে খোলো"
                        : "..."}
              </strong>
            </p>
            <div className="flex flex-wrap gap-2">
              {pushState === "off" && (
                <button
                  onClick={async () => {
                    const r = await enablePush();
                    setPushMsg(r.ok ? "চালু হয়েছে ✓" : r.reason ?? "হয়নি");
                    void refreshPush();
                  }}
                  className="px-4 py-2 rounded-xl bg-accent text-white text-sm font-medium"
                >
                  চালু করো
                </button>
              )}
              {pushState === "on" && (
                <>
                  <button
                    onClick={async () => {
                      const r = await fetch("/api/push/test", { method: "POST" });
                      const d = await r.json().catch(() => ({}));
                      setPushMsg(r.ok ? `পাঠানো হয়েছে (${d.sent ?? 0}টি ডিভাইসে)` : d.error ?? "পাঠানো যায়নি");
                    }}
                    className="px-4 py-2 rounded-xl border border-border text-sm font-medium"
                  >
                    টেস্ট নোটিফিকেশন
                  </button>
                  <button
                    onClick={async () => {
                      await disablePush();
                      setPushMsg("এই ফোনে বন্ধ করা হলো");
                      void refreshPush();
                    }}
                    className="px-4 py-2 rounded-xl border border-red-200 text-danger text-sm font-medium"
                  >
                    বন্ধ করো
                  </button>
                </>
              )}
            </div>
            {pushMsg && <p className="text-xs text-muted">{pushMsg}</p>}
          </div>
        </Section>

        <Section icon={Lock} title="PIN লক" subtitle="অ্যাপ খুলতে ৪–৬ সংখ্যার PIN লাগবে">
          <div className="space-y-3 text-sm">
            <p>
              অবস্থা: <strong>{prefs.pin_hash ? "চালু ✓" : "বন্ধ"}</strong>
            </p>
            <div className="grid grid-cols-2 gap-2 max-w-sm">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder={prefs.pin_hash ? "নতুন PIN" : "PIN"}
                value={pin1}
                onChange={(e) => setPin1(e.target.value.replace(/\D/g, ""))}
                className={inputCls}
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder="আবার PIN"
                value={pin2}
                onChange={(e) => setPin2(e.target.value.replace(/\D/g, ""))}
                className={inputCls}
              />
            </div>
            <label className="block space-y-1 max-w-sm">
              <span className="text-xs font-medium text-muted">ব্যাকগ্রাউন্ডে কতক্ষণ থাকলে আবার লক হবে</span>
              <select
                value={prefs.pin_lock_minutes}
                onChange={(e) => setPrefs({ ...prefs, pin_lock_minutes: Number(e.target.value) })}
                className={inputCls}
              >
                {[0, 1, 5, 15, 30, 60].map((m) => (
                  <option key={m} value={m}>
                    {m === 0 ? "সাথে সাথে" : `${m} মিনিট`}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => savePin(false)} className="px-4 py-2 rounded-xl bg-accent text-white text-sm font-medium">
                {prefs.pin_hash ? "PIN বদলাও" : "PIN চালু করো"}
              </button>
              {prefs.pin_hash && (
                <button onClick={() => savePin(true)} className="px-4 py-2 rounded-xl border border-red-200 text-danger text-sm font-medium">
                  PIN বন্ধ করো
                </button>
              )}
            </div>
            {pinMsg && <p className="text-xs text-muted">{pinMsg}</p>}
          </div>
        </Section>

        <Section icon={SlidersHorizontal} title="পছন্দ" subtitle="মুদ্রা, রিমাইন্ডার আর Adriana-র কণ্ঠ">
          <div className="grid sm:grid-cols-2 gap-3 text-sm">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted">ডিফল্ট মুদ্রা</span>
              <select value={prefs.currency} onChange={(e) => setPrefs({ ...prefs, currency: e.target.value })} className={inputCls}>
                {CURRENCIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted">শুধু তারিখওয়ালা টাস্কের রিমাইন্ডার কখন</span>
              <input
                type="time"
                value={prefs.reminder_time}
                onChange={(e) => setPrefs({ ...prefs, reminder_time: e.target.value })}
                className={inputCls}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted">সময়ওয়ালা টাস্কে কত মিনিট আগে মনে করাবে</span>
              <select
                value={prefs.reminder_minutes_before}
                onChange={(e) => setPrefs({ ...prefs, reminder_minutes_before: Number(e.target.value) })}
                className={inputCls}
              >
                {[0, 10, 15, 30, 60, 120].map((m) => (
                  <option key={m} value={m}>
                    {m === 0 ? "ঠিক সময়ে" : `${m} মিনিট আগে`}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted">Adriana-র কথা বলার গতি</span>
              <select
                value={prefs.voice_rate}
                onChange={(e) => setPrefs({ ...prefs, voice_rate: Number(e.target.value) })}
                className={inputCls}
              >
                <option value={0.85}>ধীরে</option>
                <option value={1}>স্বাভাবিক</option>
                <option value={1.15}>একটু দ্রুত</option>
              </select>
            </label>
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-muted">Adriana-র কণ্ঠ</span>
              <select
                value={prefs.voice_source}
                onChange={(e) => setPrefs({ ...prefs, voice_source: e.target.value as "device" | "cloud" })}
                className={inputCls}
              >
                <option value="device">ফোনের বাংলা কণ্ঠ (দ্রুত, অফলাইনেও চলে)</option>
                <option value="cloud">Gemini-র মেয়েলি কণ্ঠ (একটু ধীর, ইন্টারনেট লাগে)</option>
              </select>
              <button
                type="button"
                onClick={async () => {
                  const { speak } = await import("@/lib/voice");
                  const how = await speak("হ্যালো! আমি Adriana, তোমার পার্সোনাল সেক্রেটারি।", prefs.voice_rate, prefs.voice_source);
                  setPrefsSaved(
                    how === "failed"
                      ? "কণ্ঠ চালানো গেল না"
                      : prefs.voice_source === "cloud" && how === "device"
                        ? "Gemini কণ্ঠ পাওয়া যায়নি, ফোনের কণ্ঠ চলল"
                        : null
                  );
                }}
                className="text-xs text-accent font-medium !min-h-0"
              >
                🔊 শুনে দেখো
              </button>
            </label>
            <label className="flex items-center gap-2 sm:col-span-2">
              <input
                type="checkbox"
                checked={prefs.voice_enabled}
                onChange={(e) => setPrefs({ ...prefs, voice_enabled: e.target.checked })}
                className="w-4 h-4"
              />
              <span>Adriana উত্তর জোরে পড়ে শোনাবে (ভয়েসে প্রশ্ন করলে)</span>
            </label>
          </div>
          <div className="flex items-center gap-3 mt-4">
            <button
              onClick={savePrefs}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-accent text-white text-sm font-medium"
            >
              <Save className="w-4 h-4" /> সেভ
            </button>
            {prefsSaved && <span className="text-xs text-muted">{prefsSaved}</span>}
          </div>
        </Section>

        <Section icon={Download} title="ডেটা এক্সপোর্ট" subtitle="তোমার সব তথ্য একটা JSON ফাইলে ডাউনলোড করো">
          <button
            onClick={handleExport}
            disabled={exporting}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-border hover:bg-surface text-sm font-medium disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            {exporting ? "তৈরি হচ্ছে..." : "JSON ডাউনলোড"}
          </button>
        </Section>

        <Section icon={Trash2} title="সব মুছে নতুন শুরু" subtitle="সব তথ্য মুছবে — অ্যাকাউন্ট, সেটিংস আর নোটিফিকেশন ডিভাইস থাকবে">
          <p className="text-xs text-muted mb-3">আগে JSON ডাউনলোড করে রাখো। এটা ফেরত আনা যাবে না।</p>
          <button
            onClick={handleWipe}
            disabled={wiping}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-medium disabled:opacity-60"
          >
            <Trash2 className="w-4 h-4" />
            {wiping ? "মুছছি..." : "সব ডেটা মুছে ফেলো"}
          </button>
        </Section>
      </div>
    </div>
  );
}
