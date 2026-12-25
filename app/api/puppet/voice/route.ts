/** POST /api/puppet/voice (form: file = WAV ≤ 2 MB) → { data: { key } } — เสียงพูดของตัวละครขยับได้ เก็บใน R2 puppet/voice/ · สิทธิ์ tasks.edit */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { r2PutObject } from "@/lib/r2";

export const dynamic = "force-dynamic";
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const f = (await request.formData().catch(() => null))?.get("file"); if (!(f instanceof File)) return bad("ไม่พบไฟล์เสียง");
  if (f.size > 2_000_000) return bad("ไฟล์เสียงยาวเกินไป");
  const b = new Uint8Array(await f.arrayBuffer()), s = (o: number) => String.fromCharCode(...b.subarray(o, o + 4));
  if (b.length < 100 || s(0) !== "RIFF" || s(8) !== "WAVE") return bad("ไฟล์นี้ไม่ใช่ไฟล์เสียงที่ใช้ได้");
  const key = `puppet/voice/${crypto.randomUUID()}.wav`;
  try { await r2PutObject(key, b, "audio/wav"); } catch { return bad("เก็บไฟล์เสียงไม่สำเร็จ ลองใหม่อีกครั้ง", 502); }
  return NextResponse.json({ data: { key }, error: null });
}
