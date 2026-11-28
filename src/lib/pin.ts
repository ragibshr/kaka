"use client";
/* App PIN: PBKDF2 hash (salted with the user id) kept in user_settings.pin_hash,
   cached on the device so the lock screen works instantly. */

const CACHE = "kaka-pin-cache";

/** Stored as "<length>$<hex>" so the lock screen knows when the PIN is complete. */
export async function pinRecord(pin: string, userId: string): Promise<string> {
  return `${pin.length}$${await hashPin(pin, userId)}`;
}

export function pinLength(record: string | null): number {
  const n = Number(record?.split("$")[0]);
  return n >= 4 && n <= 6 ? n : 4;
}

export async function hashPin(pin: string, userId: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: enc.encode(`kaka:${userId}`), iterations: 150000, hash: "SHA-256" },
    key,
    256
  );
  return Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export interface PinCache {
  userId: string;
  hash: string | null;
  minutes: number;
}

export function readPinCache(): PinCache | null {
  try {
    const v = localStorage.getItem(CACHE);
    return v ? (JSON.parse(v) as PinCache) : null;
  } catch {
    return null;
  }
}

export function writePinCache(c: PinCache | null) {
  try {
    if (c) localStorage.setItem(CACHE, JSON.stringify(c));
    else localStorage.removeItem(CACHE);
  } catch {}
  window.dispatchEvent(new Event("kaka-pin-changed"));
}

export const validPin = (p: string) => /^\d{4,6}$/.test(p);
