/**
 * GET /api/assets/[id]/design-source            — ไฟล์ออกแบบตัวจริงของรายการนี้อยู่ไหน (ให้ตัวแยกชิ้นดึงมาเอง)
 *   → { data: { source: DesignSource, asset: { id,title,file_name,tags,brand_id,master_path,url,split_at } } }
 * GET /api/assets/[id]/design-source?chunk=N    — ไฟล์ใน Google Drive ท่อนที่ N (ท่อนละ 4MB · Vercel ส่งกลับได้ ~4.5MB/ครั้ง)
 *   หัว x-total-size = ขนาดทั้งไฟล์ · ระบบหาไฟล์จากรายการนี้เองทุกครั้ง (ผู้เรียกระบุไฟล์ Drive เองไม่ได้)
 * ของกลาง: lib/split-pieces-server (resolveDesignSource / driveReadChunk) · สิทธิ์ assets.view
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { driveConfigured } from "@/lib/google-drive";
import { resolveDesignSource, driveReadChunk, SPLIT_CHUNK_BYTES } from "@/lib/split-pieces-server";
import { urlFor, loadTags } from "../../shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardApi(request, "assets.view");
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: a } = await admin.from("assets")
    .select("id, title, file_name, ext, size_bytes, master_url, master_path, brand_id, r2_key, split_at, status")
    .eq("id", id).maybeSingle();
  if (!a || a.status !== "active") return NextResponse.json({ error: "ไม่พบไฟล์ในคลัง (หรืออยู่ในถังขยะ)" }, { status: 404 });

  const needsDrive = /drive\.google\.com|docs\.google\.com/i.test(String(a.master_url ?? ""));
  if (needsDrive && !driveConfigured()) return NextResponse.json({ error: "ยังไม่ได้ต่อ Google Drive ของบริษัท" }, { status: 503 });
  let source;
  try { source = await resolveDesignSource(a as Parameters<typeof resolveDesignSource>[0]); }
  catch (e) { return NextResponse.json({ error: `หาไฟล์ต้นฉบับไม่สำเร็จ: ${e instanceof Error ? e.message : String(e)}` }, { status: 502 }); }

  const chunkRaw = request.nextUrl.searchParams.get("chunk");
  if (chunkRaw != null) {
    const n = Number(chunkRaw);
    if (source.kind !== "drive" || !Number.isInteger(n) || n < 0) return NextResponse.json({ error: "ไฟล์นี้ไม่ได้อยู่ใน Drive" }, { status: 400 });
    try {
      const { bytes, total } = await driveReadChunk(source.file_id, n * SPLIT_CHUNK_BYTES);
      return new NextResponse(Buffer.from(bytes), {
        headers: { "Content-Type": "application/octet-stream", "x-total-size": String(total ?? source.size ?? ""), "Cache-Control": "no-store" },
      });
    } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 }); }
  }

  const tags = (await loadTags(admin, [id])).get(id) ?? [];
  return NextResponse.json({
    data: {
      source,
      asset: { id: a.id, title: a.title, file_name: a.file_name, tags, brand_id: a.brand_id ?? null, master_path: a.master_path ?? null, url: urlFor(String(a.r2_key)), split_at: a.split_at ?? null },
    },
    error: null,
  });
}
