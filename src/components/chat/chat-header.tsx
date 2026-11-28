"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, Settings } from "lucide-react";
import { MenuSheet } from "@/components/layout/menu-sheet";

/** Chat header: Adriana as a small round photo, plus the ☰ menu and settings. */
export function ChatHeader() {
  const [menu, setMenu] = useState(false);
  return (
    <header className="flex items-center justify-between px-3 py-2.5 border-b border-border bg-white/95 backdrop-blur-md sticky top-0 z-40">
      <Link href="/" className="flex items-center gap-3" aria-label="অফিসে ফেরো">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/adriana/welcome.webp" alt="Adriana" className="w-11 h-11 rounded-full object-cover object-[50%_15%] border-2 border-amber-200 shadow-sm" />
        <div>
          <h1 className="text-base font-semibold text-foreground leading-tight">Adriana</h1>
          <p className="text-xs text-success flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-success inline-block" />
            তোমার সেক্রেটারি · অনলাইন
          </p>
        </div>
      </Link>

      <div className="flex items-center gap-1">
        <button
          onClick={() => setMenu(true)}
          aria-label="মেনু"
          className="w-10 h-10 rounded-full flex items-center justify-center text-foreground hover:bg-surface"
        >
          <Menu className="w-5 h-5" />
        </button>
        <Link
          href="/settings"
          aria-label="সেটিংস"
          className="w-10 h-10 rounded-full flex items-center justify-center text-muted hover:text-foreground hover:bg-surface"
        >
          <Settings className="w-5 h-5" />
        </Link>
      </div>
      <MenuSheet open={menu} onClose={() => setMenu(false)} />
    </header>
  );
}
