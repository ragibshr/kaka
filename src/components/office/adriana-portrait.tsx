"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

export type Pose = "welcome" | "thinking" | "happy" | "writing";

/**
 * Adriana's picture. Looks for /adriana/<pose>.webp, falls back to /adriana/welcome.webp,
 * and finally to a drawn placeholder until the real artwork is added to public/adriana/.
 */
export function AdrianaPortrait({ pose, className }: { pose: Pose; className?: string }) {
  const sources = [...new Set([`/adriana/${pose}.webp`, "/adriana/welcome.webp"])];
  const [idx, setIdx] = useState(0);
  const failed = idx >= sources.length;

  return (
    <div className={cn("relative overflow-hidden bg-gradient-to-b from-sky-100 to-amber-50", className)}>
      {!failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={sources[idx]}
          src={sources[idx]}
          alt="Adriana — তোমার সেক্রেটারি"
          onError={() => setIdx((i) => i + 1)}
          className="absolute inset-0 w-full h-full object-cover object-[50%_20%] animate-breathe"
        />
      ) : (
        <Placeholder />
      )}
    </div>
  );
}

/** Daylight office drawing used until Adriana's photos are added. */
function Placeholder() {
  return (
    <svg viewBox="0 0 300 400" className="absolute inset-0 w-full h-full" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#BFE3FF" />
          <stop offset="1" stopColor="#EAF6FF" />
        </linearGradient>
        <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF8EE" />
          <stop offset="1" stopColor="#F6EBDA" />
        </linearGradient>
      </defs>
      <rect width="300" height="400" fill="url(#wall)" />
      {/* window */}
      <rect x="40" y="30" width="220" height="150" rx="6" fill="url(#sky)" stroke="#D9C4A5" strokeWidth="6" />
      <line x1="150" y1="30" x2="150" y2="180" stroke="#D9C4A5" strokeWidth="5" />
      <circle cx="215" cy="70" r="18" fill="#FFE8A3" />
      {/* city skyline */}
      <path d="M46 180 V140 h22 v-20 h18 v30 h16 v-45 h20 v55 h22 v-25 h18 v25 h30 v-35 h24 v35 h20 v40 z" fill="#C9DCEB" />
      {/* person silhouette */}
      <circle cx="150" cy="215" r="34" fill="#7A5A44" />
      <ellipse cx="150" cy="222" rx="27" ry="31" fill="#E7B995" />
      <path d="M116 214 q34 -58 68 0 q-6 -30 -34 -32 q-28 2 -34 32 z" fill="#4A3426" />
      <path d="M85 330 q65 -70 130 0 v20 h-130 z" fill="#2C3E66" />
      <path d="M135 268 l15 28 l15 -28 z" fill="#FFF7EA" />
      {/* desk */}
      <rect x="0" y="330" width="300" height="70" fill="#C8A27A" />
      <rect x="0" y="330" width="300" height="8" fill="#B08960" />
      <rect x="200" y="300" width="60" height="34" rx="3" fill="#4B5563" />
      <rect x="40" y="306" width="22" height="26" rx="3" fill="#E5E7EB" />
      <path d="M44 306 q7 -26 14 0" fill="#4CAF50" />
      <rect x="78" y="146" width="144" height="24" rx="12" fill="#FFFFFF" opacity="0.9" />
      <text x="150" y="162" textAnchor="middle" fontSize="11" fill="#5B4636" fontFamily="sans-serif">
        Adriana-র ছবি শীঘ্রই আসছে
      </text>
    </svg>
  );
}
