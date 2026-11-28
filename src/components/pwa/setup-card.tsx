"use client";

import { useEffect, useState } from "react";
import { Bell, Download, X } from "lucide-react";
import { canInstall, onInstallAvailability, promptInstall, isStandalone, enablePush, notificationPermission } from "@/lib/pwa";

/** Office-screen card: offers "install the app" and "turn on reminders" until both are done. */
export function SetupCard() {
  const [installable, setInstallable] = useState(false);
  const [perm, setPerm] = useState<string>("granted");
  const [hidden, setHidden] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    setInstallable(canInstall() && !isStandalone());
    setPerm(notificationPermission());
    try {
      setHidden(sessionStorage.getItem("kaka-setup-hidden") === "1");
    } catch {
      setHidden(false);
    }
    const off = onInstallAvailability(() => setInstallable(canInstall() && !isStandalone()));
    return () => {
      off();
    };
  }, []);

  const needPush = perm === "default";
  if (hidden || (!installable && !needPush)) return null;

  return (
    <div className="relative bg-white/90 border border-amber-200 rounded-2xl p-3 shadow-sm space-y-2">
      <button
        onClick={() => {
          setHidden(true);
          try {
            sessionStorage.setItem("kaka-setup-hidden", "1");
          } catch {}
        }}
        className="absolute top-2 right-2 p-1 text-muted !min-h-0 !min-w-0"
        aria-label="লুকাও"
      >
        <X className="w-4 h-4" />
      </button>
      <p className="text-sm font-semibold text-foreground pr-6">Adriana-কে ফোনে রাখো</p>
      <div className="flex flex-wrap gap-2">
        {installable && (
          <button
            onClick={async () => {
              await promptInstall();
              setInstallable(canInstall());
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-accent text-white text-xs font-medium !min-h-0"
          >
            <Download className="w-3.5 h-3.5" /> অ্যাপ ইনস্টল করো
          </button>
        )}
        {needPush && (
          <button
            onClick={async () => {
              const r = await enablePush();
              setPerm(notificationPermission());
              setMsg(r.ok ? "রিমাইন্ডার চালু হয়েছে ✓" : r.reason ?? "হয়নি");
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-accent text-accent text-xs font-medium !min-h-0"
          >
            <Bell className="w-3.5 h-3.5" /> রিমাইন্ডার চালু করো
          </button>
        )}
      </div>
      {msg && <p className="text-xs text-muted">{msg}</p>}
    </div>
  );
}
