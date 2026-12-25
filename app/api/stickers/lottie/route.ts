/**
 * ส่งไฟล์ขยับ (Lottie JSON) ของคลังสติกเกอร์กลาง — ระดับเดียวกับ /api/assets/vector (ต้องรู้ key)
 *   รับเฉพาะ key รูปแบบ library/…-anim.json · ไฟล์ถูกตัดโค้ดที่ฝังมาแล้วตั้งแต่ตอนเก็บ (lib/lottie-recolor)
 */
import { NextResponse } from "next/server";
import { r2GetObject } from "@/lib/r2";
import { LOTTIE_KEY_RE } from "@/lib/lottie-recolor";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<NextResponse> {
  const key = new URL(request.url).searchParams.get("key") ?? "";
  if (!LOTTIE_KEY_RE.test(key) || key.includes("..")) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 404 });
  try {
    const obj = await r2GetObject(key);
    if (!obj) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 404 });
    const text = await new Response(obj.body).text();   // อ่านจนจบเสมอ (ห้ามตัดกลางทาง)
    return new NextResponse(text, {
      headers: { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=2592000, immutable" },
    });
  } catch { return NextResponse.json({ error: "โหลดไฟล์ไม่สำเร็จ" }, { status: 502 }); }
}
