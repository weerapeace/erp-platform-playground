/**
 * GET /api/pattern-tickets/files-search?q=  — ค้นไฟล์แพทเทิร์น (AI · EPS · PDF · SVG · DXF) ในโฟลเดอร์ Drive ของ "ทุกตั๋ว" (เจ้าของขอ 2026-12-10)
 *   → { data: [{ ticket: {id, ticket_no, title, sku_code}, file: {id, name, ext, size, modified} }] }
 *   q ตรงกับ ชื่อไฟล์ / เลขตั๋ว / ชื่องาน / SKU (ไม่ใส่ = ไฟล์ล่าสุดทั้งหมด) · ดูตั๋วที่มีโฟลเดอร์ ล่าสุด 60 ใบ · ผลสูงสุด 200 ไฟล์
 *   ดึงตัวไฟล์ = /api/pattern-tickets/[id]/files?file=&chunk= ตัวเดิม (เช็กว่าไฟล์อยู่ในโฟลเดอร์ของตั๋วจริงทุกครั้ง)
 *   ใช้ที่: components/pattern-studio/import-file-modal (แท็บตั๋วงานช่าง › "ค้นไฟล์ทุกตั๋ว") · ดูอย่างเดียว · สิทธิ์ pattern.view
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { driveConfigured, driveListEntries } from "@/lib/google-drive";
import { PATTERN_TABLE } from "@/lib/pattern-tickets-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const VECTOR_EXTS = new Set(["ai", "eps", "pdf", "svg", "dxf"]);
const MAX_TICKETS = 60, MAX_RESULTS = 200, BATCH = 8;
const extOf = (n: string) => n.split(".").pop()?.toLowerCase() ?? "";

type Hit = { ticket: { id: string; ticket_no: string | null; title: string; sku_code: string | null }; file: { id: string; name: string; ext: string; size: number | null; modified: string | null } };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "pattern.view"); if (denied) return denied;
  if (!driveConfigured()) return NextResponse.json({ error: "ยังไม่ได้ต่อ Google Drive ของบริษัท" }, { status: 503 });
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 80);

  const { data: tickets, error } = await supabaseAdmin().from(PATTERN_TABLE)
    .select("id, ticket_no, title, sku_code, drive_folder_id, updated_at")
    .not("drive_folder_id", "is", null).order("updated_at", { ascending: false }).limit(MAX_TICKETS);
  if (error) return NextResponse.json({ error: "โหลดตั๋วงานไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });

  const hits: Hit[] = [];
  let failed = 0;
  const rows = tickets ?? [];
  for (let i = 0; i < rows.length; i += BATCH) {
    const part = await Promise.all(rows.slice(i, i + BATCH).map(async (t) => {
      try { return { t, files: (await driveListEntries(t.drive_folder_id as string)).filter((e) => !e.isFolder && VECTOR_EXTS.has(extOf(e.name))) }; }
      catch { failed++; return { t, files: [] }; }
    }));
    for (const { t, files } of part) {
      const tText = `${t.ticket_no ?? ""} ${t.title ?? ""} ${t.sku_code ?? ""}`.toLowerCase();
      for (const e of files) {
        if (q && !e.name.toLowerCase().includes(q) && !tText.includes(q)) continue;
        hits.push({
          ticket: { id: t.id, ticket_no: t.ticket_no ?? null, title: t.title ?? "", sku_code: t.sku_code ?? null },
          file: { id: e.shortcutTargetId ?? e.id, name: e.name, ext: extOf(e.name), size: e.shortcutTargetId ? null : e.size ?? null, modified: e.modifiedTime ?? null },
        });
      }
    }
  }
  hits.sort((a, b) => (b.file.modified ?? "").localeCompare(a.file.modified ?? ""));
  return NextResponse.json({ data: hits.slice(0, MAX_RESULTS), failed, error: null });
}
