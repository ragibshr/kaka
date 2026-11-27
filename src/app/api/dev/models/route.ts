import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";

/** Dev helper: list the Gemini models this API key can use (names containing "image" first). */
export async function GET() {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", {
    headers: { "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
  });
  const j = await res.json();
  const names: string[] = (j.models ?? []).map((m: { name: string }) => m.name.replace("models/", ""));
  return NextResponse.json({ status: res.status, image: names.filter((n) => /image|imagen/i.test(n)), all: names });
}
