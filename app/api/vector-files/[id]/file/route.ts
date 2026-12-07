/**
 * /api/vector-files/[id]/file?v=<version id>&as=thumb|raw — ดูไฟล์ใน Drive ผ่านแอป (ต้องล็อกอิน + vector.view)
 *   as=thumb (ค่าเริ่ม) → ภาพตัวอย่างที่ Drive ทำไว้ (รูป · PDF · AI แบบ PDF compatible) &w=ความกว้าง
 *   as=raw              → ตัวไฟล์ (เฉพาะ SVG/PNG/JPG ไม่เกิน 4MB — ไฟล์ใหญ่/ชนิดอื่นรอตัวแปลงเซสชัน 1)
 *   ไม่ส่ง v = เวอร์ชันล่าสุด (เวอร์ชันใหม่สุด ถ้าไม่มี = ต้นฉบับ)
 * ไม่ใช้ /api/drive/thumb (ตัวนั้นไม่ต้องล็อกอิน) เพราะไฟล์ลูกค้าเป็นความลับ (สเปกข้อ 13)
 * SVG ส่งพร้อม Content-Security-Policy ห้ามรันสคริปต์ — หน้าเว็บเปิดผ่าน <img> เท่านั้น
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { driveAccessToken, driveThumbnail } from "@/lib/google-drive";
import { VECTOR_INLINE_MAX_BYTES, VECTOR_INLINE_KINDS, vectorKindOf, MIME_OF } from "@/lib/vector-editor/shared";
import { isUuid } from "@/lib/vector-editor/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Params = { params: Promise<{ id: string }> };
type Ver = { id: string; kind: string; drive_file_id: string; file_name: string; size_bytes: number | null };

export async function GET(request: NextRequest, { params }: Params): Promise<Response> {
  const denied = await guardApi(request, "vector.view"); if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 404 });
  const sp = request.nextUrl.searchParams;
  const admin = supabaseAdmin();
  let q = admin.from("erp_vector_file_versions").select("id, kind, drive_file_id, file_name, size_bytes").eq("file_id", id).neq("kind", "export");
  const v = sp.get("v");
  if (v) { if (!isUuid(v)) return NextResponse.json({ error: "ไม่พบเวอร์ชัน" }, { status: 404 }); q = q.eq("id", v); }
  const { data } = await q.order("version_no", { ascending: false }).limit(1).maybeSingle();
  const ver = data as Ver | null;
  if (!ver) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 404 });

  if (sp.get("as") === "raw") {
    const kind = vectorKindOf(ver.file_name);
    if (!kind || !VECTOR_INLINE_KINDS.includes(kind)) return NextResponse.json({ error: "ชนิดไฟล์นี้ยังเปิดตรงไม่ได้" }, { status: 415 });
    if ((ver.size_bytes ?? 0) > VECTOR_INLINE_MAX_BYTES) return NextResponse.json({ error: "ไฟล์ใหญ่เกิน 4MB — ดูจากภาพตัวอย่างหรือเปิดใน Drive" }, { status: 413 });
    const token = await driveAccessToken();
    const dl = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(ver.drive_file_id)}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${token}` } });
    if (!dl.ok || !dl.body) return NextResponse.json({ error: "โหลดไฟล์จาก Drive ไม่สำเร็จ" }, { status: 502 });
    return new Response(dl.body, { headers: {
      "Content-Type": MIME_OF[kind], "Cache-Control": "private, max-age=300",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:", "X-Content-Type-Options": "nosniff",
    } });
  }

  const w = Math.min(1600, Math.max(80, parseInt(sp.get("w") ?? "400", 10) || 400));
  const t = await driveThumbnail(ver.drive_file_id, w).catch(() => null);
  if (!t) return NextResponse.json({ error: "ไฟล์นี้ยังไม่มีภาพตัวอย่าง" }, { status: 404 });
  return new Response(Buffer.from(t.bytes), { headers: { "Content-Type": t.contentType, "Cache-Control": "private, max-age=3600" } });
}
