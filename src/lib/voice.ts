"use client";

/* Bengali voice: speech recognition (mic → text) and Adriana's voice (text → speech). */

// ── Speech recognition ─────────────────────────────────────
type SR = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

export function recognitionSupported(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export const MIC_ERRORS: Record<string, string> = {
  "not-allowed": "মাইকের অনুমতি নেই — ফোনের Settings → Apps → Kaka → Permissions → Microphone চালু করো।",
  "service-not-allowed": "মাইকের অনুমতি নেই — ফোনের সেটিংসে মাইক চালু করো।",
  network: "ভয়েস বুঝতে ইন্টারনেট লাগে — সংযোগ দেখো।",
  "audio-capture": "মাইক পাওয়া যাচ্ছে না।",
  "language-not-supported": "এই ফোনে বাংলা ভয়েস টাইপিং নেই — Google অ্যাপ আপডেট করো।",
};

/**
 * Listen once. `onPartial` gets the live text; resolves with the final text ("" if nothing heard).
 * Returns a stop() so the caller can end early (the text so far is kept).
 */
export function listen(opts: {
  lang?: string;
  onPartial?: (text: string) => void;
  onError?: (code: string) => void;
}): { done: Promise<string>; stop: () => void } {
  const w = window as unknown as Record<string, new () => SR>;
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  const rec = new Ctor();
  rec.lang = opts.lang ?? "bn-BD";
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  let finalText = "";
  let interim = "";
  const done = new Promise<string>((resolve) => {
    rec.onresult = (e) => {
      interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else interim += r[0].transcript;
      }
      opts.onPartial?.((finalText + interim).trim());
    };
    rec.onerror = (e) => {
      if (e.error !== "no-speech" && e.error !== "aborted") opts.onError?.(e.error);
    };
    rec.onend = () => resolve((finalText || interim).trim());
  });
  try {
    rec.start();
  } catch {
    opts.onError?.("audio-capture");
  }
  return { done, stop: () => rec.stop() };
}

// ── Adriana's voice ────────────────────────────────────────
/** Remove emojis, markdown and bullets so the voice reads cleanly. */
export function speakable(text: string): string {
  return text
    .replace(/[*_#`>~]/g, "")
    .replace(/^[•\-]\s*/gm, "")
    .replace(/\p{Extended_Pictographic}|️|‍/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

let voicesCache: SpeechSynthesisVoice[] | null = null;
function voices(): Promise<SpeechSynthesisVoice[]> {
  if (voicesCache?.length) return Promise.resolve(voicesCache);
  return new Promise((resolve) => {
    const v = speechSynthesis.getVoices();
    if (v.length) return resolve((voicesCache = v));
    const t = setTimeout(() => resolve((voicesCache = speechSynthesis.getVoices())), 1200);
    speechSynthesis.onvoiceschanged = () => {
      clearTimeout(t);
      resolve((voicesCache = speechSynthesis.getVoices()));
    };
  });
}

/** Best Bengali voice on this device (female/Google preferred), or null. */
export async function bengaliVoice(): Promise<SpeechSynthesisVoice | null> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const bn = (await voices()).filter((v) => v.lang.toLowerCase().startsWith("bn"));
  if (!bn.length) return null;
  const score = (v: SpeechSynthesisVoice) =>
    (v.lang.toLowerCase() === "bn-bd" ? 4 : 0) + (/female|google/i.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0);
  return bn.sort((a, b) => score(b) - score(a))[0];
}

let currentAudio: HTMLAudioElement | null = null;

export function stopSpeaking() {
  try {
    speechSynthesis.cancel();
  } catch {}
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
}

/** Speak text in Adriana's voice. Resolves when she finishes (or fails). */
export async function speak(text: string, rate = 1, source: "device" | "cloud" = "device"): Promise<"device" | "cloud" | "failed"> {
  const clean = speakable(text);
  if (!clean) return "failed";
  stopSpeaking();
  if (source === "cloud") {
    const r = await speakCloud(clean, rate);
    if (r !== "failed") return r;
    // cloud voice unavailable (quota / network) → fall back to the phone's voice
  }
  const voice = await bengaliVoice();
  // Bengali text needs a Bengali voice; English-only replies can use any device voice
  const isBengali = /[ঀ-৿]/.test(clean);
  if (voice || (!isBengali && "speechSynthesis" in window)) {
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(clean);
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      } else u.lang = "en-US";
      u.rate = rate;
      u.pitch = 1.08;
      u.onend = () => resolve("device");
      u.onerror = () => resolve("failed");
      speechSynthesis.speak(u);
    });
  }
  return speakCloud(clean, rate);
}

async function speakCloud(clean: string, rate: number): Promise<"cloud" | "failed"> {
  try {
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: clean }),
    });
    if (!res.ok) return "failed";
    const url = URL.createObjectURL(await res.blob());
    const audio = new Audio(url);
    audio.playbackRate = rate;
    currentAudio = audio;
    return await new Promise((resolve) => {
      audio.onended = () => {
        URL.revokeObjectURL(url);
        resolve("cloud");
      };
      audio.onerror = () => resolve("failed");
      audio.play().catch(() => resolve("failed"));
    });
  } catch {
    return "failed";
  }
}
