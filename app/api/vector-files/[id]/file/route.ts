/**
 * /api/vector-files/[id]/file?v=<version id>&as=thumb|raw — ดูไฟล์ใน Drive ผ่านแอป (ต้องล็อกอิน + vector.view)
 *   as=thumb (ค่าเริ่ม) → ภาพตัวอย่างที่ Drive ทำไว้ (รูป · PDF · AI แบบ PDF compatible) &w=ความกว้าง
 *   as=raw              → ตัวไฟล์ (เฉพาะ SVG/PNG/JPG ไม่เกิน 4MB) · ไว้แสดงด้วย <img>
 *   as=raw&range=a-b    → ตัวไฟล์ทีละช่วง (ทุกชนิด · ช่วงละไม่เกิน 4MB) → เซสชัน 1: ตัวแก้ไขโหลดไฟล์ใหญ่ทีละชิ้นมาแปลงในเบราว์เซอร์
 *                         ส่งหัว X-Total-Size = ขนาดไฟล์ทั้งหมด
 *   as=download         → ดาวน์โหลดไฟล์ส่งออกล่าสุด (หรือ v=เวอร์ชันส่งออก) แบบแนบไฟล์ · เกิน 4MB = พาไปหน้าไฟล์ใน Drive · ลงประวัติ vector.download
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
import { requestActor } from "@/lib/request-actor";
import { writeAudit } from "@/lib/audit";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** ช่วงละไม่เกินนี้ (ทางออกของ Vercel ~4.5MB) */
const RANGE_MAX = 4 * 1024 * 1024;

type Params = { params: Promise<{ id: string }> };
type Ver = { id: string; kind: string; drive_file_id: string; file_name: string; size_bytes: number | null };

export async function GET(request: NextRequest, { params }: Params): Promise<Response> {
  const denied = await guardApi(request, "vector.view"); if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 404 });
  const sp = request.nextUrl.searchParams;
  const admin = supabaseAdmin();

  // ── ดาวน์โหลดไฟล์ส่งออกล่าสุด (ปุ่ม "ส่งออก" ในกล่องใบสั่งขาย) ──
  if (sp.get("as") === "download") {
    let eq = admin.from("erp_vector_file_versions").select("id, drive_file_id, drive_url, file_name, size_bytes").eq("file_id", id).eq("kind", "export");
    const ev = sp.get("v");
    if (ev) { if (!isUuid(ev)) return NextResponse.json({ error: "ไม่พบเวอร์ชัน" }, { status: 404 }); eq = eq.eq("id", ev); }
    const { data: x } = await eq.order("created_at", { ascending: false }).limit(1).maybeSingle();
    const e = x as { id: string; drive_file_id: string; drive_url: string | null; file_name: string; size_bytes: number | null } | null;
    if (!e) return NextResponse.json({ error: "ยังไม่มีไฟล์ส่งออก — ส่งออกได้จากหน้าตัวแก้ไข" }, { status: 404 });
    const actor = await requestActor(supabaseFromRequest(request));
    await writeAudit(admin, { action: "vector.download", entityType: "erp_vector_files", entityId: id, actorId: actor.id, actorName: actor.name, metadata: { version_id: e.id, file_name: e.file_name } }).catch(() => {});
    const big = e.size_bytes == null || e.size_bytes > RANGE_MAX;
    const viewUrl = e.drive_url || `https://drive.google.com/file/d/${encodeURIComponent(e.drive_file_id)}/view`;
    if (big) return NextResponse.redirect(viewUrl, 302);
    const token = await driveAccessToken();
    const dl = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(e.drive_file_id)}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${token}` } });
    if (!dl.ok || !dl.body) return NextResponse.redirect(viewUrl, 302);
    const ascii = e.file_name.replace(/[^ -~]/g, "_").replace(/"/g, "");
    return new Response(dl.body, { headers: {
      "Content-Type": "application/octet-stream", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(e.file_name)}`,
    } });
  }

  let q = admin.from("erp_vector_file_versions").select("id, kind, drive_file_id, file_name, size_bytes").eq("file_id", id).neq("kind", "export");
  const v = sp.get("v");
  if (v) { if (!isUuid(v)) return NextResponse.json({ error: "ไม่พบเวอร์ชัน" }, { status: 404 }); q = q.eq("id", v); }
  const { data } = await q.order("version_no", { ascending: false }).limit(1).maybeSingle();
  const ver = data as Ver | null;
  if (!ver) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 404 });

  const range = sp.get("range");
  if (sp.get("as") === "raw" && range) {
    const m = /^(\d+)-(\d+)$/.exec(range);
    if (!m) return NextResponse.json({ error: "ช่วงไฟล์ไม่ถูกต้อง" }, { status: 400 });
    const a = Number(m[1]), b = Math.min(Number(m[2]), a + RANGE_MAX - 1);
    const total = ver.size_bytes ?? null;
    const empty = (t: number) => new Response(new Uint8Array(0), { headers: { "Content-Type": "application/octet-stream", "X-Total-Size": String(t) } });
    if (total != null && a >= total) return empty(total);
    const token = await driveAccessToken();
    const dl = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(ver.drive_file_id)}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${token}`, Range: `bytes=${a}-${b}` } });
    if (dl.status === 416) return empty(total ?? a);
    if (!dl.ok) return NextResponse.json({ error: "โหลดไฟล์จาก Drive ไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 502 });
    const cr = /\/(\d+)$/.exec(dl.headers.get("content-range") ?? "");
    const buf = new Uint8Array(await dl.arrayBuffer());
    // Drive ไม่ตัดช่วงให้ (ตอบ 200 ทั้งไฟล์) → ตัดเอง
    const body = dl.status === 200 ? buf.subarray(a, b + 1) : buf;
    return new Response(body, { headers: {
      "Content-Type": "application/octet-stream", "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff",
      "X-Total-Size": String(cr ? Number(cr[1]) : total ?? buf.length),
    } });
  }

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
