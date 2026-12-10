/**
 * /api/vector-files/[id]/library-link — หลังส่งออกจาก Vector Editor ลงคลังรูปกลางแล้ว ผูกรูปนั้นให้ใช้งานต่อได้ทันที (2026-12-10)
 *   POST { asset_id } — vector.export · audit
 *   1) หมวด = Artwork (assets.source) — งานที่ส่งออกจากงานออกแบบ ไม่ใช่ "รูปที่อัปเอง"
 *   2) โฟลเดอร์ Drive ของการ์ด (master_url) = โฟลเดอร์ "ส่งออก" ของงานนี้ (เฉพาะการ์ดที่ยังไม่มีโฟลเดอร์) → ปุ่ม "ใช้ไฟล์จาก Drive" ในหน้าจัดเรียงเห็นไฟล์
 *   3) PNG = เป็น "ไฟล์พิมพ์" ของลายทันที (assets.nest_print_file · ของกลาง lib/print-store) → หน้าจัดเรียงงานพิมพ์ใส่ไฟล์ให้เองทุกเครื่อง
 *   4) ขนาดชิ้นงานจริง (size_mm ไม่รวมขอบเผื่อ) → assets.sizes เป็น cm · มีขนาดนี้แล้วไม่เพิ่มซ้ำ · ขนาดเดิมเก็บไว้ทุกตัว (lib/vector-editor/library-size)
 *   แตะเฉพาะการ์ดที่เพิ่งส่งออกจากตัวแก้ไข (r2_key ขึ้นต้น vector-exports/) — การ์ดอื่นที่ชื่อ/เนื้อไฟล์ซ้ำ ไม่แตะ
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { r2GetObject } from "@/lib/r2";
import { cleanPrintName, linkPrintToAsset, storePrintBytes, type PrintFile } from "@/lib/print-store";
import { ensureVectorFolders, isUuid, loadOrder } from "@/lib/vector-editor/server";
import { normalizeSizes, type AssetSize } from "@/app/api/assets/shared";
import { addExportSize, sizeFromMm } from "@/lib/vector-editor/library-size";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

type Params = { params: Promise<{ id: string }> };
const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });

export async function POST(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.export"); if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return err("ไม่พบไฟล์", 404);
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const assetId = b.asset_id;
  if (!isUuid(assetId)) return err("ไม่พบรูปในคลัง", 404);
  const admin = supabaseAdmin();
  const { data: f } = await admin.from("erp_vector_files").select("id, name, brand_id, so_order_id, drive_folder_id").eq("id", id).maybeSingle();
  if (!f) return err("ไม่พบไฟล์", 404);
  const { data: a } = await admin.from("assets").select("id, title, file_name, content_type, source, master_url, brand_id, r2_key, nest_print_file, sizes").eq("id", assetId).maybeSingle();
  if (!a) return err("ไม่พบรูปในคลัง", 404);
  const asset = a as { id: string; title: string | null; file_name: string | null; content_type: string | null; source: string | null; master_url: string | null; brand_id: string | null; r2_key: string | null; nest_print_file: unknown; sizes: unknown };
  if (!(asset.r2_key ?? "").startsWith("vector-exports/")) return NextResponse.json({ data: { skipped: true }, error: null });
  const file = f as { name: string; brand_id: string | null; so_order_id: string | null; drive_folder_id: string | null };

  const warnings: string[] = [];
  // 2) โฟลเดอร์ "ส่งออก" ของงาน (สร้างไว้แล้วตั้งแต่เปิดงาน · หายไป = สร้างใหม่ในโครงเดิม)
  let folderUrl: string | null = null;
  if (!asset.master_url) {
    try {
      const fo = await ensureVectorFolders(admin, { order: await loadOrder(admin, file.so_order_id), brandId: file.brand_id, orderFolderId: file.drive_folder_id });
      folderUrl = `https://drive.google.com/drive/folders/${fo.export}`;
    } catch (e) { warnings.push(e instanceof Error ? e.message : "drive"); }
  }
  const patch: Record<string, unknown> = { source: "artwork" };
  if (folderUrl) patch.master_url = folderUrl;
  if (!asset.brand_id && file.brand_id) patch.brand_id = file.brand_id;
  // 4) ขนาดชิ้นงาน → การ์ดลาย (หน้าจัดเรียงงานพิมพ์ใช้ · ไม่ต้องพิมพ์เอง)
  const sm = (b.size_mm ?? null) as { w?: unknown; h?: unknown } | null;
  const cm = sm ? sizeFromMm(Number(sm.w), Number(sm.h)) : null;
  const oldSizes = normalizeSizes(asset.sizes);
  let sizeAdded: AssetSize | null = null;
  if (cm) {
    const r = addExportSize(oldSizes, cm);
    if (r.added) { sizeAdded = r.added; patch.sizes = r.sizes; }
  }
  const before: Record<string, unknown> = { source: asset.source, master_url: asset.master_url, brand_id: asset.brand_id };
  if (patch.sizes) before.sizes = oldSizes;
  const changes = auditDiff(before, patch);
  if (changes.length) {
    const { error } = await admin.from("assets").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", asset.id);
    if (error) return err(error.message, 500);
    await writeAuditFor(request, admin, { action: "update", entityType: "asset", entityId: asset.id,
      metadata: { title: asset.title, via: "vector-export", vector_file_id: id, vector_file: file.name, changes } });
  }

  // 3) PNG → ไฟล์พิมพ์ของลาย (ส่งออกใหม่ = แทนที่ไฟล์เดิม · ไฟล์เก่ายังอยู่ในคลัง)
  let print: PrintFile | null = null;
  const isPng = asset.content_type === "image/png" || /\.png$/i.test(asset.file_name ?? "");
  if (isPng) {
    try {
      const o = await r2GetObject(asset.r2_key!);
      if (o) {
        const buf = await new Response(o.body).arrayBuffer();
        const stored = await storePrintBytes(buf);
        print = await linkPrintToAsset(request, asset.id, { ...stored, name: cleanPrintName(asset.file_name, stored.sha) }, "vector-export");
      } else warnings.push("ไม่พบไฟล์ในคลัง");
    } catch (e) { warnings.push(e instanceof Error ? e.message : "print"); }
  }
  return NextResponse.json({ data: { source: "artwork", folder_url: folderUrl ?? asset.master_url, print, warnings, size: cm, size_added: !!sizeAdded }, error: null });
}
