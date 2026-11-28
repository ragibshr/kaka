"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { SECTIONS } from "@/lib/sections";

/** The ☰ menu: every section of the app in one sheet. */
export function MenuSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const path = usePathname();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] bg-black/40 flex items-end md:items-center justify-center" onClick={onClose}>
      <nav
        className="w-full md:max-w-md max-h-[85vh] overflow-y-auto bg-white rounded-t-3xl md:rounded-3xl p-4 pb-6 shadow-xl animate-bubble-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3 px-1">
          <div className="flex items-center gap-2">
            <img src="/icons/icon-192.png" alt="" className="w-9 h-9 rounded-full" />
            <p className="text-base font-bold text-foreground">Adriana-র ফাইল কেবিনেট</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-full text-muted hover:bg-surface !min-h-0 !min-w-0" aria-label="বন্ধ">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {SECTIONS.map((s) => (
            <Link
              key={s.href}
              href={s.href}
              onClick={onClose}
              className={cn(
                "flex items-start gap-2.5 p-3 rounded-2xl border transition-colors",
                path === s.href ? "bg-accent-light border-accent/40" : "bg-surface/60 border-border hover:bg-surface"
              )}
            >
              <s.icon className="w-5 h-5 mt-0.5 shrink-0 text-accent" />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-foreground leading-tight">{s.label}</span>
                <span className="block text-[11px] text-muted leading-tight mt-0.5">{s.hint}</span>
              </span>
            </Link>
          ))}
        </div>
        <p className="text-[11px] text-muted text-center mt-4">চ্যাটে বললেও খুলে যাবে — যেমন &quot;বাজেট দেখাও&quot;</p>
      </nav>
    </div>
  );
}
