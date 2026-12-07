/**
 * 💌 ส่งไฟล์ฟอนต์ที่อัปโหลด (โดเมนเดียวกับเว็บ → ใช้ใน @font-face ได้ ไม่ติด CORS) — สิทธิ์ order_ops.view · studio.view · vector.view
 * ฟอนต์ที่อยู่ในถังขยะยังเปิดได้ (การ์ดเก่าที่ใช้ฟอนต์นั้นจะได้ไม่เพี้ยน)
 */
import { NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { r2GetObject } from "@/lib/r2";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = { ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2" };

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  // ฟอนต์แบรนด์ใช้ร่วมกับ Creative Studio (รอบ 5) → คนที่ดู Studio ได้ก็โหลดฟอนต์ได้
  if (!(await apiCan(request, "studio.view")) && !(await apiCan(request, "vector.view"))) { const denied = await guardApi(request, "order_ops.view"); if (denied) return denied; }
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "ไม่พบฟอนต์" }, { status: 404 });
  const { data } = await supabaseAdmin().from("gift_card_fonts").select("r2_key, format, name").eq("id", id).maybeSingle();
  if (!data) return NextResponse.json({ error: "ไม่พบฟอนต์" }, { status: 404 });
  try {
    const obj = await r2GetObject(String(data.r2_key));
    if (!obj) return NextResponse.json({ error: "ไม่พบไฟล์ฟอนต์" }, { status: 404 });
    const buf = await new Response(obj.body).arrayBuffer();   // อ่านจนจบเสมอ (ห้ามตัดกลางทาง — R2 บน Vercel ค้าง)
    const headers: Record<string, string> = { "Content-Type": TYPES[String(data.format)] ?? "application/octet-stream", "Cache-Control": "private, max-age=2592000, immutable" };
    // ?dl=1 = ดาวน์โหลดลงคอม (หน้าคลังฟอนต์ · Studio รอบ 8) ตั้งชื่อไฟล์ตามชื่อในทะเบียน
    if (new URL(request.url).searchParams.get("dl") === "1") {
      const base = String(data.name ?? "font").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 60) || "font";
      headers["Content-Disposition"] = `attachment; filename="font.${data.format}"; filename*=UTF-8''${encodeURIComponent(base)}.${data.format}`;
    }
    return new NextResponse(buf, { headers });
  } catch {
    return NextResponse.json({ error: "โหลดฟอนต์ไม่สำเร็จ" }, { status: 502 });
  }
}
