/**
 * ไฟล์แพทเทิร์น (เวกเตอร์) ในโฟลเดอร์ Drive ของตั๋วงาน Pattern — ให้เครื่องมือวาดชิ้น "นำเข้าไฟล์ › จากตั๋วงานช่าง Pattern" ดึงไปอ่าน
 *
 * GET /api/pattern-tickets/[id]/files                    → { data: { files: [{ id,name,ext,size,modified }], folder_url } }
 *      เฉพาะไฟล์ที่อ่านได้: ai · eps · pdf · svg · dxf (ไฟล์อื่นในโฟลเดอร์ไม่ส่ง)
 * GET /api/pattern-tickets/[id]/files?file=ID&chunk=N    → เนื้อไฟล์ท่อนที่ N (ท่อนละ 4MB · Vercel ส่งกลับได้ ~4.5MB/ครั้ง)
 *      หัว x-total-size = ขนาดทั้งไฟล์ · ไฟล์ต้องอยู่ในโฟลเดอร์ของตั๋วนี้เท่านั้น (เช็กทุกครั้ง กันขอไฟล์ Drive อื่น)
 * ทางลัด (เช่น ไฟล์จากกลุ่มไลน์ส่งงานออกแบบที่ "ส่งให้งานช่าง") = ใช้ไฟล์จริงที่ทางลัดชี้ (id = ไฟล์จริง)
 * ดูอย่างเดียว ไม่แก้อะไร · ของกลาง: lib/google-drive driveListEntries · lib/split-pieces-server driveReadChunk · สิทธิ์ pattern.view
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { driveConfigured, driveFileMeta, driveListEntries } from "@/lib/google-drive";
import { driveReadChunk, SPLIT_CHUNK_BYTES } from "@/lib/split-pieces-server";
import { PATTERN_TABLE } from "@/lib/pattern-tickets-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const VECTOR_EXTS = new Set(["ai", "eps", "pdf", "svg", "dxf"]);
const MAX_BYTES = 60 * 1024 * 1024;   // อ่านในเบราว์เซอร์ — ไฟล์ใหญ่กว่านี้มักมีรูปฝัง ช้าและไม่จำเป็น
const UUID = /^[0-9a-f-]{36}$/i;
const extOf = (n: string) => n.split(".").pop()?.toLowerCase() ?? "";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const denied = await guardApi(request, "pattern.view"); if (denied) return denied;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "ไม่พบตั๋วนี้" }, { status: 404 });
  const { data: t } = await supabaseAdmin().from(PATTERN_TABLE).select("id, drive_folder_id, drive_folder_url").eq("id", id).maybeSingle();
  if (!t) return NextResponse.json({ error: "ไม่พบตั๋วนี้" }, { status: 404 });
  if (!t.drive_folder_id) return NextResponse.json({ data: { files: [], folder_url: null }, error: null });
  if (!driveConfigured()) return NextResponse.json({ error: "ยังไม่ได้ต่อ Google Drive ของบริษัท" }, { status: 503 });

  let all;
  try {
    all = (await driveListEntries(t.drive_folder_id)).filter((e) => !e.isFolder)
      .map((e) => (e.shortcutTargetId ? { ...e, id: e.shortcutTargetId, size: undefined as number | undefined, shortcut: true } : { ...e, shortcut: false }));
  }
  catch { return NextResponse.json({ error: "เปิดโฟลเดอร์ Drive ของตั๋วไม่สำเร็จ กรุณาลองใหม่" }, { status: 502 }); }
  const files = all.filter((f) => VECTOR_EXTS.has(extOf(f.name)));

  const fileId = request.nextUrl.searchParams.get("file");
  if (fileId != null) {
    const f = files.find((x) => x.id === fileId);
    if (!f) return NextResponse.json({ error: "ไม่พบไฟล์นี้ในโฟลเดอร์ของตั๋ว" }, { status: 404 });
    const size = f.size ?? (f.shortcut ? (await driveFileMeta(f.id))?.size : undefined);
    if ((size ?? 0) > MAX_BYTES) return NextResponse.json({ error: "ไฟล์ใหญ่เกิน 60MB — ส่งออกเฉพาะชิ้นแพทเทิร์นเป็นไฟล์ใหม่ก่อน" }, { status: 413 });
    const n = Number(request.nextUrl.searchParams.get("chunk") ?? "0");
    if (!Number.isInteger(n) || n < 0) return NextResponse.json({ error: "ท่อนไฟล์ไม่ถูกต้อง" }, { status: 400 });
    try {
      const { bytes, total } = await driveReadChunk(f.id, n * SPLIT_CHUNK_BYTES);
      return new NextResponse(Buffer.from(bytes), {
        headers: { "Content-Type": "application/octet-stream", "x-total-size": String(total ?? f.size ?? ""), "Cache-Control": "no-store" },
      });
    } catch { return NextResponse.json({ error: "ดึงไฟล์จาก Drive ไม่สำเร็จ กรุณาลองใหม่" }, { status: 502 }); }
  }

  return NextResponse.json({
    data: {
      files: files.map((f) => ({ id: f.id, name: f.name, ext: extOf(f.name), size: f.size ?? null, modified: f.modifiedTime ?? null })),
      folder_url: t.drive_folder_url ?? null,
    },
    error: null,
  });
}
