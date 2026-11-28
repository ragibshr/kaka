"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Lock, Delete } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getSettings } from "@/lib/settings";
import { pinRecord, pinLength, readPinCache, writePinCache, type PinCache } from "@/lib/pin";

const UNLOCKED_AT = "kaka-unlocked-at";
const HIDDEN_AT = "kaka-hidden-at";

/** Full-screen PIN lock. Locks on a fresh open and after being in the background for `minutes`. */
export function PinGate() {
  const path = usePathname();
  const [cache, setCache] = useState<PinCache | null>(null);
  const [locked, setLocked] = useState(false);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const fails = useRef(0);

  const shouldLock = useCallback((c: PinCache | null) => {
    if (!c?.hash) return false;
    try {
      const last = Number(sessionStorage.getItem(UNLOCKED_AT) || 0);
      const hidden = Number(sessionStorage.getItem(HIDDEN_AT) || 0);
      if (!last) return true; // fresh open
      if (hidden && Date.now() - hidden >= c.minutes * 60000) return true;
      return false;
    } catch {
      return true;
    }
  }, []);

  // initial: use cached hash instantly, then refresh from the server
  useEffect(() => {
    const c = readPinCache();
    setCache(c);
    setLocked(shouldLock(c));
    const supabase = createClient();
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      const s = await getSettings(supabase).catch(() => null);
      if (!s) return;
      const fresh = { userId: data.user.id, hash: s.pin_hash, minutes: s.pin_lock_minutes };
      writePinCache(fresh);
    });
    const onChange = () => setCache(readPinCache());
    window.addEventListener("kaka-pin-changed", onChange);
    return () => window.removeEventListener("kaka-pin-changed", onChange);
  }, [shouldLock]);

  // background → foreground
  useEffect(() => {
    const onVis = () => {
      try {
        if (document.visibilityState === "hidden") sessionStorage.setItem(HIDDEN_AT, String(Date.now()));
        else {
          const c = readPinCache();
          if (shouldLock(c)) setLocked(true);
          sessionStorage.removeItem(HIDDEN_AT);
        }
      } catch {}
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [shouldLock]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const check = useCallback(
    async (value: string) => {
      if (!cache?.hash) return;
      const h = await pinRecord(value, cache.userId);
      if (h === cache.hash) {
        try {
          sessionStorage.setItem(UNLOCKED_AT, String(Date.now()));
        } catch {}
        fails.current = 0;
        setLocked(false);
        setPin("");
        setError(null);
      } else {
        fails.current++;
        setPin("");
        if (fails.current >= 5) {
          fails.current = 0;
          setWait(30);
          setError("অনেকবার ভুল হয়েছে — ৩০ সেকেন্ড অপেক্ষা করো");
        } else setError("ভুল PIN");
      }
    },
    [cache]
  );

  const press = (d: string) => {
    if (wait > 0) return;
    const len = pinLength(cache?.hash ?? null);
    const next = (pin + d).slice(0, len);
    setPin(next);
    setError(null);
    if (next.length === len) void check(next);
  };

  const forgot = async () => {
    if (!confirm("PIN ভুলে গেলে লগআউট করে আবার পাসওয়ার্ড দিয়ে লগইন করতে হবে। তারপর সেটিংস থেকে নতুন PIN দিও। লগআউট করবে?")) return;
    writePinCache(null);
    try {
      sessionStorage.setItem(UNLOCKED_AT, String(Date.now()));
    } catch {}
    await createClient().auth.signOut();
    window.location.href = "/auth";
  };

  if (path === "/auth" || !locked || !cache?.hash) return null;

  return (
    <div className="fixed inset-0 z-[100] bg-gradient-to-b from-amber-50 to-white flex flex-col items-center justify-center px-6 select-none">
      <img src="/icons/icon-192.png" alt="" className="w-20 h-20 rounded-full shadow-md mb-3" />
      <p className="text-base font-semibold text-foreground flex items-center gap-1.5">
        <Lock className="w-4 h-4" /> PIN দাও
      </p>
      <div className="flex gap-3 my-5 h-4">
        {Array.from({ length: pinLength(cache.hash) }).map((_, i) => (
          <span key={i} className={`w-3.5 h-3.5 rounded-full border-2 border-accent ${i < pin.length ? "bg-accent" : ""}`} />
        ))}
      </div>
      <p className="text-sm text-danger h-5 mb-2">{wait > 0 ? `${error} (${wait})` : error}</p>
      <div className="grid grid-cols-3 gap-4">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <button
            key={d}
            onClick={() => press(d)}
            className="w-16 h-16 rounded-full bg-white border border-border text-2xl font-semibold shadow-sm active:bg-surface"
          >
            {d}
          </button>
        ))}
        <span />
        <button onClick={() => press("0")} className="w-16 h-16 rounded-full bg-white border border-border text-2xl font-semibold shadow-sm active:bg-surface">
          0
        </button>
        <button onClick={() => setPin((p) => p.slice(0, -1))} className="w-16 h-16 rounded-full flex items-center justify-center text-muted" aria-label="মুছো">
          <Delete className="w-6 h-6" />
        </button>
      </div>
      <button onClick={forgot} className="mt-6 text-xs text-muted underline">
        PIN ভুলে গেছি
      </button>
    </div>
  );
}
