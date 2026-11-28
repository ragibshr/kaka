import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { logApiCall } from "@/lib/logger";

/**
 * Fallback voice for Adriana when the phone has no Bengali voice installed:
 * Gemini text-to-speech → 24 kHz mono PCM, wrapped as WAV.
 */
const TTS_MODEL = process.env.GEMINI_TTS_MODEL || "gemini-2.5-flash-preview-tts";

function wav(pcm: Buffer, rate = 24000): Buffer {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(1, 22); // mono
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const key = process.env.GEMINI_API_KEY;
  if (!key) return NextResponse.json({ error: "no key" }, { status: 500 });
  const body = (await request.json().catch(() => null)) as { text?: string } | null;
  const text = body?.text?.trim().slice(0, 600);
  if (!text) return NextResponse.json({ error: "text লাগবে" }, { status: 400 });

  const start = Date.now();
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${TTS_MODEL}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `Say warmly and naturally, like a friendly young secretary: ${text}` }] }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Aoede" } } },
      },
    }),
    signal: AbortSignal.timeout(25000),
  }).catch((e) => e as Error);

  if (res instanceof Error || !res.ok) {
    const status = res instanceof Error ? 0 : res.status;
    await logApiCall(auth.supabase, {
      provider: "gemini",
      endpoint: "tts",
      status,
      latencyMs: Date.now() - start,
      error: res instanceof Error ? res.message : (await res.text()).slice(0, 300),
    });
    return NextResponse.json({ error: "tts failed", status }, { status: 502 });
  }
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] } }[];
  };
  const part = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!part?.inlineData?.data) return NextResponse.json({ error: "no audio" }, { status: 502 });
  const rate = Number(part.inlineData.mimeType?.match(/rate=(\d+)/)?.[1] ?? 24000);
  await logApiCall(auth.supabase, { provider: "gemini", endpoint: "tts", status: 200, latencyMs: Date.now() - start, error: null });
  return new NextResponse(new Uint8Array(wav(Buffer.from(part.inlineData.data, "base64"), rate)), {
    headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" },
  });
}
