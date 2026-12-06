/**
 * ใบงานออกแบบ ↔ อัลบั้มรูป (ผูกผ่านสินค้า · สเปก §11 แบบ A) — ตรรกะ: lib/design-sheet-album-links-server
 * GET ?sheet=<id>        → อัลบั้ม SAMPLE + Contents ที่มีสินค้าตรงกับใบงาน (รูปปก · สีที่เลือก) — สิทธิ์ products.view
 * GET ?codes=A,B         → ใบงานที่มีสินค้าเหล่านี้ (ป๊อปอัลบั้ม Contents "ใช้ในงานออกแบบ") — สิทธิ์ assets.view
 * POST {sheet_id, album_id, op:"link"|"unlink"}            → เติม/เอาสินค้าของใบงานออกจากอัลบั้ม — สิทธิ์ assets.edit · audit
 * POST {op:"restore", album_id, before:{parent_sku_codes, sku_codes}} → ย้อนกลับ (ปุ่มย้อนในแจ้งผล) — สิทธิ์ assets.edit · audit
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAudit } from "@/lib/audit";
import { actorId } from "@/app/api/assets/shared";
import { codeList } from "@/lib/sample-product-links";
import { albumsForCodes, linkSheetAlbum, loadAlbumProducts, saveAlbumProducts, sheetParentCodes, sheetsForCodes } from "@/lib/design-sheet-album-links-server";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const noStore = { headers: { "Cache-Control": "no-store" } };

export async function GET(request: NextRequest) {
  const sp = new URL(request.url).searchParams;
  const admin = supabaseAdmin();
  const sheetId = sp.get("sheet");
  try {
    if (sheetId) {
      const denied = await guardApi(request, "products.view");
      if (denied) return denied;
      if (!UUID.test(sheetId)) return NextResponse.json({ error: "sheet ไม่ถูกต้อง" }, { status: 400 });
      const { data: s } = await admin.from("design_sheets").select("id, parent_sku_code, parent_sku_codes").eq("id", sheetId).maybeSingle();
      if (!s) return NextResponse.json({ error: "ไม่พบใบงาน" }, { status: 404 });
      const codes = sheetParentCodes(s as { parent_sku_code: string | null; parent_sku_codes: unknown });
      return NextResponse.json({ data: { codes, albums: await albumsForCodes(admin, codes) }, error: null }, noStore);
    }
    const denied = await guardApi(request, "assets.view");
    if (denied) return denied;
    const codes = (sp.get("codes") ?? "").split(",").map((c) => c.trim()).filter(Boolean).slice(0, 20);
    return NextResponse.json({ data: { sheets: await sheetsForCodes(admin, codes) }, error: null }, noStore);
  } catch (e) {
    console.error("[design-sheet-links] GET failed:", e);
    return NextResponse.json({ error: "โหลดการเชื่อมไม่สำเร็จ" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "assets.edit");
  if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const admin = supabaseAdmin();
  const albumId = String(body.album_id ?? "");
  if (!UUID.test(albumId)) return NextResponse.json({ error: "album_id ไม่ถูกต้อง" }, { status: 400 });
  const audit = async (entityId: string, metadata: Record<string, unknown>) =>
    writeAudit(admin, { action: "update", entityType: "asset_collection", entityId, actorId: await actorId(request), metadata: { field: "design_sheet_link", ...metadata } });
  try {
    if (body.op === "restore") {
      const album = await loadAlbumProducts(admin, albumId);
      if (!album) return NextResponse.json({ error: "ไม่พบอัลบั้ม" }, { status: 404 });
      const b = (body.before && typeof body.before === "object" ? body.before : {}) as Record<string, unknown>;
      const before = { parent_sku_codes: codeList(b.parent_sku_codes).slice(0, 5), sku_codes: codeList(b.sku_codes) };
      await saveAlbumProducts(admin, albumId, album.kind, before);
      await audit(albumId, { op: "restore", kind: album.kind, changes: auditDiff(album.products, before) });
      return NextResponse.json({ data: { album_id: albumId, ...before }, error: null });
    }
    const op = body.op === "unlink" ? "unlink" : body.op === "link" ? "link" : null;
    const sheetId = String(body.sheet_id ?? "");
    if (!op || !UUID.test(sheetId)) return NextResponse.json({ error: "ข้อมูลไม่ครบ" }, { status: 400 });
    const r = await linkSheetAlbum(admin, sheetId, albumId, op);
    if (r.changed) await audit(albumId, { op, kind: r.kind, sheet_id: r.sheet.id, sheet_code: r.sheet.code, changes: auditDiff(r.before, r.after) });
    return NextResponse.json({ data: r, error: null });
  } catch (e) {
    const msg = (e as Error).message;
    console.error("[design-sheet-links] POST failed:", msg);
    return NextResponse.json({ error: msg || "บันทึกไม่สำเร็จ" }, { status: 400 });
  }
}
