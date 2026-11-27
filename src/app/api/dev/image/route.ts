import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";

export const maxDuration = 120;

/**
 * Dev helper used to create Adriana's artwork with Gemini image generation.
 * body: { name, prompt, refs?: string[] (names of earlier images in assets/adriana to keep the same face), model? }
 * Saves PNG to Supabase Storage: assets/adriana/<name>.png (public URL returned).
 */
export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const { name, prompt, refs = [], model } = await request.json();
  if (!name || !prompt) return NextResponse.json({ error: "name and prompt required" }, { status: 400 });

  const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/assets/adriana`;
  const parts: unknown[] = [];
  for (const ref of refs as string[]) {
    const r = await fetch(`${base}/${ref}.png?t=${Date.now()}`);
    if (!r.ok) return NextResponse.json({ error: `ref ${ref} not found` }, { status: 400 });
    parts.push({ inlineData: { mimeType: "image/png", data: Buffer.from(await r.arrayBuffer()).toString("base64") } });
  }
  parts.push({ text: prompt });

  const m = model || process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image";
  const start = Date.now();
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": process.env.GEMINI_API_KEY ?? "", "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: { responseModalities: ["TEXT", "IMAGE"] },
    }),
  });
  const j = await res.json();
  if (!res.ok) return NextResponse.json({ error: j?.error?.message ?? `HTTP ${res.status}`, status: res.status, model: m }, { status: 502 });

  const outParts = j.candidates?.[0]?.content?.parts ?? [];
  const img = outParts.find((p: { inlineData?: { data: string } }) => p.inlineData?.data);
  const text = outParts.map((p: { text?: string }) => p.text ?? "").join(" ").trim();
  if (!img) return NextResponse.json({ error: "no image returned", text, finish: j.candidates?.[0]?.finishReason, model: m }, { status: 502 });

  const path = `adriana/${name}.png`;
  const { error } = await auth.supabase.storage
    .from("assets")
    .upload(path, Buffer.from(img.inlineData.data, "base64"), { contentType: img.inlineData.mimeType || "image/png", upsert: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ url: `${base}/${name}.png`, model: m, ms: Date.now() - start, text });
}
