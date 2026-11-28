"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { MenuSheet } from "./menu-sheet";

/** Small round ☰ button on every inner page (home and chat have their own). */
export function FloatingMenu() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  if (path === "/" || path === "/chat" || path === "/auth") return null;
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label="মেনু"
        className="fixed z-50 right-4 bottom-5 w-14 h-14 rounded-full bg-accent text-white shadow-lg flex items-center justify-center"
      >
        <Menu className="w-6 h-6" />
      </button>
      <MenuSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}
