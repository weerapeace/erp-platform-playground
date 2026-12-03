/**
 * จับคู่อัตโนมัติ (หน้าจับคู่รหัส SKU › ปุ่ม "จับคู่อัตโนมัติ" + แท็บ "ผลจับคู่อัตโนมัติ")
 *   GET               → { preview: นับว่าจะทำอะไร (ไม่เขียน), batches } · สิทธิ์ products.platforms.view
 *   GET ?detail=1&batch= → ผลของชุด (ทุกแถว + สถานะปัจจุบัน + รูป) · ไม่ส่ง batch = ชุดล่าสุด
 *   POST { action: "step", batch, map, create, shops?, limit?, scope? } → ทำ 1 ส่วน (เรียกซ้ำจน remaining = 0) · สร้าง SKU ต้องมี products.create
 *   POST { action: "undo", batch } → ย้อนทั้งชุดทีละส่วน
 *   GET ?new_colors=1 → สีที่ขาดใต้รุ่น + SKU สีที่ยังไม่ผูกรุ่น · POST { action: "new_colors", batch, colours:[{colour_code,name}] } → สร้างทีละส่วน
 *   POST { action: "link_orphans", ids } / { action: "unlink_orphans", link_id } → ผูก/เลิกผูก SKU สีกับรุ่น (products.edit)
 *   POST { action: "ignore_rows", batch, keys } → ตั้งไม่ต้องจับคู่รายตัว (ย้อน = redo_rows)
 *   POST { action: "repair", batch } → บันทึกคู่ที่ค้าง (SKU ที่สร้างแล้วแต่บันทึกคู่ไม่สำเร็จ)
 *   POST { action: "review", batch, keys, on } · { action: "undo_rows" | "redo_rows", batch, keys } → รายตัว
 *   ทุกคำสั่งเขียนต้องมี products.platforms.edit · กติกา lib/sku-auto-match · ทำงาน lib/sku-auto-match-server · ไม่แตะอะไรบนร้าน
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi, apiCan } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { previewAuto, applyStep, undoStep, listBatches, loadBatchDetail, setReviewed, undoRows, redoRows, repairBatch, ignoreRows, loadNewColours, createNewColoursStep, linkOrphans, unlinkOrphans } from "@/lib/sku-auto-match-server";
import { isStockShop, type StockShop } from "@/lib/online-stock";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;
const BATCH_RE = /^[a-z0-9-]{6,40}$/i;

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  try {
    const admin = supabaseAdmin();
    if (sp.get("new_colors") === "1") return NextResponse.json(await loadNewColours(admin));
    if (sp.get("detail") === "1") {
      const batch = sp.get("batch");
      if (batch && !BATCH_RE.test(batch)) return NextResponse.json({ error: "ไม่พบชุด" }, { status: 400 });
      return NextResponse.json(await loadBatchDetail(admin, batch));
    }
    const [preview, batches] = await Promise.all([previewAuto(admin), listBatches(admin)]);
    return NextResponse.json({ preview, batches });
  } catch (e) {
    console.error("[sku-match/auto GET]", e);
    return NextResponse.json({ error: "โหลดไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.edit"); if (denied) return denied;
  let body: { action?: string; batch?: string; map?: boolean; create?: boolean; ignore?: boolean; colours?: unknown; ids?: unknown; link_id?: string; shops?: unknown; limit?: unknown; scope?: unknown; keys?: unknown; on?: boolean };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const { data: { user: u0 } } = await supabaseFromRequest(request).auth.getUser();
  const actor0 = { id: u0?.id ?? null, name: u0?.email ?? null };
  // ผูก SKU สีกับรุ่น (ไม่ต้องมีชุด) — แก้ข้อมูลสินค้า ต้องมีสิทธิ์แก้สินค้า
  if (body.action === "link_orphans" || body.action === "unlink_orphans") {
    if (!(await apiCan(request, "products.edit"))) return NextResponse.json({ error: "ต้องมีสิทธิ์แก้สินค้า" }, { status: 403 });
    try {
      if (body.action === "link_orphans") return NextResponse.json(await linkOrphans(supabaseAdmin(), Array.isArray(body.ids) ? body.ids.map(String).slice(0, 5000) : [], actor0));
      return NextResponse.json(await unlinkOrphans(supabaseAdmin(), String(body.link_id ?? ""), actor0));
    } catch (e) { console.error("[sku-match/auto orphans]", e); return NextResponse.json({ error: "ทำรายการไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 }); }
  }
  const batch = String(body.batch ?? "").trim();
  if (!BATCH_RE.test(batch)) return NextResponse.json({ error: "ไม่พบชุด" }, { status: 400 });
  const keys = Array.isArray(body.keys) ? body.keys.map(String).filter((k) => k.includes("|")).slice(0, 5000) : [];
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = { id: user?.id ?? null, name: user?.email ?? null };
  const admin = supabaseAdmin();
  try {
    switch (body.action) {
      case "undo": return NextResponse.json(await undoStep(admin, batch, actor));
      case "step": {
        if (body.create && !(await apiCan(request, "products.create"))) return NextResponse.json({ error: "สร้าง SKU ต้องมีสิทธิ์เพิ่มสินค้า" }, { status: 403 });
        const shops = Array.isArray(body.shops) ? body.shops.filter(isStockShop) as StockShop[] : null;
        const limit = Number(body.limit) > 0 ? Math.min(Number(body.limit), 100000) : null;
        return NextResponse.json(await applyStep(admin, { batch, doMap: !!body.map, doCreate: !!body.create, doIgnore: !!body.ignore, actor, shops, limit, scope: typeof body.scope === "string" ? body.scope.slice(0, 80) : null }));
      }
      case "review": if (!keys.length) break; return NextResponse.json(await setReviewed(admin, batch, keys, body.on !== false, actor));
      case "undo_rows": if (!keys.length) break; return NextResponse.json(await undoRows(admin, batch, keys, actor));
      case "redo_rows": if (!keys.length) break; return NextResponse.json(await redoRows(admin, batch, keys, actor));
      case "repair": return NextResponse.json(await repairBatch(admin, batch, actor));
      case "new_colors": {
        if (!(await apiCan(request, "products.create"))) return NextResponse.json({ error: "สร้าง SKU ต้องมีสิทธิ์เพิ่มสินค้า" }, { status: 403 });
        const colours = Array.isArray(body.colours) ? (body.colours as { colour_code?: unknown; name?: unknown }[]).map((c) => ({ colour_code: String(c.colour_code ?? ""), name: String(c.name ?? "").slice(0, 80) })).filter((c) => c.colour_code).slice(0, 500) : [];
        if (!colours.length) break;
        return NextResponse.json(await createNewColoursStep(admin, { batch, colours, actor }));
      }
      case "ignore_rows": if (!keys.length) break; return NextResponse.json(await ignoreRows(admin, batch, keys, actor));
    }
    return NextResponse.json({ error: "คำสั่งไม่ถูกต้อง" }, { status: 400 });
  } catch (e) {
    console.error("[sku-match/auto POST]", e);
    const msg = e instanceof Error && /ชุด/.test(e.message) ? e.message : "ทำรายการไม่สำเร็จ กรุณาลองใหม่";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
